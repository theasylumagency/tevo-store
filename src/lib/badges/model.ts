import type { Product } from "../catalog/types";
import { localTime } from "../homepage/model";
import { homeEligible, selectCollection } from "../homepage/selection";
import type { HomeDocument } from "../homepage/model";
import { isEquipmentComponent, machineTypes } from "../decisions/mega-panel";

const DAY = 86400_000;
export const NEW_DAYS = 14;
export const FREQUENT_MIN_ORDERS = 5;
export const FREQUENT_PER_CATEGORY = 3;

export function tbilisiDay(now: number) {
  return new Date(now + 4 * 3600_000).toISOString().slice(0, 10);
}
export function validDay(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(localTime(day + "T00:00"));
}
type Daily = { day: string; productId: string; reason: string };
type Debut = { productId: string; since: number };
export type SalesCount = { id: string; orders: number; units: number };
export type Badge = { kind: "daily" | "seasonal" | "new" | "frequent" | "fits"; detail: string };
export const badgeLabels = { daily: "დღის პროდუქტი", seasonal: "სეზონური არჩევანი", new: "ახალი მაღაზიაში",
  frequent: "ხშირად ყიდულობენ", fits: "შენს მოდელს ერგება" } as const;
export type ProductBadges = { badge?: Badge; fits?: { id: string; name: string }[] };

/** One non-price label. The shopper's exact model can supersede the public selection. */
export function buildBadges(products: Product[], doc: HomeDocument, days: Daily[], debuts: Debut[], sales: SalesCount[], now: number) {
  const visible = new Map(products.filter(p => p.visible).map(p => [p.id, p]));
  const result = new Map<string, ProductBadges>();
  function assign(id: string, badge: Badge) { result.set(id, { badge }); }
  const categoryCounts = new Map<string, number>();
  const byFrequency = [...sales].sort((a, b) => b.orders - a.orders || b.units - a.units || a.id.localeCompare(b.id));
  for (const s of byFrequency) {
    const p = visible.get(s.id);
    if (!p || s.orders < FREQUENT_MIN_ORDERS) continue;
    const count = categoryCounts.get(p.category) ?? 0;
    if (count >= FREQUENT_PER_CATEGORY) continue;
    categoryCounts.set(p.category, count + 1);
    assign(p.id, { kind: "frequent", detail: "ბოლო 30 დღეში " + s.orders + " გადახდილ და დადასტურებულ შეკვეთაშია." });
  }
  for (const d of debuts) {
    if (visible.has(d.productId) && d.since <= now && now < d.since + NEW_DAYS * DAY)
      assign(d.productId, { kind: "new", detail: "პირველად გამოქვეყნდა " + tbilisiDay(d.since) + "." });
  }
  const season = doc.seasonal;
  if (doc.layouts[doc.preset].includes("seasonal") && season.start && season.end &&
      localTime(season.start) <= now && now < localTime(season.end) && season.text.trim()) {
    for (const p of selectCollection(season, products)) assign(p.id, { kind: "seasonal", detail: season.text });
  }
  const pick = days.find(d => d.day === tbilisiDay(now));
  const selected = pick && visible.get(pick.productId);
  if (pick && selected && homeEligible(selected)) assign(selected.id, { kind: "daily", detail: pick.reason });

  const types = machineTypes();
  for (const p of visible.values()) {
    if (!isEquipmentComponent(p.product_type)) continue;
    const matches = new Map<string, string>();
    for (const r of p.relations) {
      const model = visible.get(r.product_id);
      if (r.type === "fits" && model && model.id !== p.id && model.brand && model.model?.trim() && types.has(model.product_type))
        matches.set(model.id, model.name);
    }
    if (matches.size) result.set(p.id, { ...result.get(p.id), fits: [...matches].map(([id, name]) => ({ id, name })) });
  }
  return result;
}

export function personalizedBadge(data: ProductBadges | undefined, active: string, saved: string[]) {
  const match = data?.fits?.find(m => active ? m.id === active : saved.includes(m.id));
  return match ? { kind: "fits" as const, detail: match.name } : data?.badge;
}
