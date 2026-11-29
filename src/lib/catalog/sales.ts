import "server-only";
import { and, asc, desc, eq, gte, gt, lt } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { priceHistory, storeCatalogs, storeSales } from "@/db/schema";
import { localTime } from "@/lib/homepage/model";
import { CatalogInputError } from "./publication";
import { forStore, lockedCatalog, nextCatalogVersion, type Tx, type StoreRow } from "./lock";
import { currentTetri, priorLowest, saleAllowed, type SaleWindow } from "./sale-model";
import type { Catalog } from "./types";

const key = (id: string) => and(eq(storeSales.storeId, getStore().id), eq(storeSales.productId, id));
async function reference(tx: Tx, productId: string, start: number, normal: number) {
  const since = new Date(start - 30 * 86400_000);
  const prices = await tx.select().from(priceHistory).where(and(eq(priceHistory.storeId, getStore().id),
    eq(priceHistory.productId, productId), gte(priceHistory.createdAt, since)))
    .orderBy(asc(priceHistory.createdAt), asc(priceHistory.id));
  const sales = await tx.select().from(storeSales).where(and(key(productId), lt(storeSales.starts, new Date(start)), gt(storeSales.ends, since)));
  return priorLowest(start, normal, prices.map(p => ({ at: p.createdAt.getTime(), before: currentTetri(p.before) })),
    sales.map(s => ({ start: +s.starts, end: Math.min(+s.ends, s.closedAt?.getTime() ?? Infinity), amount: s.amount })));
}
function close(tx: Tx, productId: string, saleId: number, actor: string, now: number) {
  return tx.update(storeSales).set({ closedAt: new Date(now), closedBy: actor }).where(and(key(productId), eq(storeSales.id, saleId)));
}
/** Called under the catalog write lock, inside the same transaction as imports and price publication. */
export async function reconcileSales(tx: Tx, row: StoreRow, source: Catalog, published: Catalog, actor: string) {
  const windows = { ...row.saleWindows }, now = Date.now();
  for (const [id, w] of Object.entries(windows)) {
    if (w.end <= now) { delete windows[id]; continue; }
    const normal = published.products.find(p => p.id === id), floor = source.products.find(p => p.id === id);
    if (!saleAllowed(w.amount, floor, normal)) {
      await close(tx, id, w.id, actor + " · ფასის ან კატალოგის ცვლილება", now);
      delete windows[id];
    } else if (now < w.start) {
      const regular = currentTetri(normal?.price)!;
      windows[id] = { ...w, regular, lowest: await reference(tx, id, w.start, regular) };
    }
  }
  return windows;
}
export async function saleHistory(productId: string) {
  return (await getDb()).select().from(storeSales).where(key(productId)).orderBy(desc(storeSales.id)).limit(20);
}
type Command = { kind: "start"; amount: string; start: string; end: string } | { kind: "stop"; saleId: number };
export async function changeSale(productId: string, version: string, command: Command, actor: string) {
  return (await getDb()).transaction(async tx => {
    const row = await lockedCatalog(tx), now = Date.now();
    if (row.published.generated_at !== version) throw new CatalogInputError("კატალოგი შეიცვალა. განაახლე გვერდი და გადაამოწმე ფასები.");
    const windows = { ...row.saleWindows }, existing = windows[productId];
    if (command.kind === "stop") {
      if (!existing || existing.id !== command.saleId || existing.end <= now) throw new CatalogInputError("ეს აქცია უკვე დასრულებულია.");
      await close(tx, productId, existing.id, actor, now);
      delete windows[productId];
    } else {
      if (existing && existing.end > now) throw new CatalogInputError("პროდუქტზე უკვე არის მიმდინარე ან დაგეგმილი აქცია.");
      const input = command.amount.trim().replace(",", ".");
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(input)) throw new CatalogInputError("მიუთითე აქციის ფასი ლარში, მაქსიმუმ ორი ათწილადით.");
      const amount = Math.round(Number(input) * 100);
      const start = command.start ? localTime(command.start) : now, end = localTime(command.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < now || end <= start)
        throw new CatalogInputError("დასაწყისისთვის აირჩიე მომავალი დრო ან დატოვე ცარიელი. დასასრული უნდა იყოს დასაწყისის შემდეგ.");
      const source = row.source.products.find(p => p.id === productId), normal = row.published.products.find(p => p.id === productId);
      if (!saleAllowed(amount, source, normal)) throw new CatalogInputError("აქციის ფასი უნდა იყოს ხიდის მინიმუმის ტოლი ან მეტი და მაღაზიის მოქმედ ფასზე ნაკლები. პროდუქტი გამოქვეყნებული უნდა იყოს.");
      const regular = currentTetri(normal?.price)!;
      const lowest = await reference(tx, productId, start, regular);
      const [sale] = await tx.insert(storeSales).values({ storeId: row.storeId, productId, amount, starts: new Date(start), ends: new Date(end), actor })
        .returning({ id: storeSales.id });
      windows[productId] = { ...sale, start, end, amount, regular, lowest } satisfies SaleWindow;
    }
    await tx.update(storeCatalogs).set({ saleWindows: windows, published: { ...row.published, generated_at: nextCatalogVersion(row) } }).where(forStore());
  });
}
