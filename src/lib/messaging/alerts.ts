import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getStore } from "@/config/store";
import { readPublication } from "@/lib/catalog/published";
import { currentTetri } from "@/lib/catalog/sale-model";
import { catalogProductIdPattern, type Product } from "@/lib/catalog/types";
import { formatTetri } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { siteUrl } from "@/lib/site";
import { canRequestAlert, productAlertDue, type AlertView, type ProductAlertKind } from "./alert-model";
import { readSmsPreferences } from "./preferences";
import { renderSms } from "./policy";
import { reminderHours } from "./schedule-rules";
import { getSmsSender, prepareSmsText } from "./sms";

type AlertRow = {
  token_hash: string; phone: string; phone_hash: string; product_id: string;
  status: string; price_tetri: number | null; kind: ProductAlertKind;
};
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const expired: AlertView = { state: "expired" };

function ready() {
  const sender = getSmsSender();
  return sender?.id === "smsoffice" && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(siteUrl()) &&
    (process.env.SESSION_SECRET?.length ?? 0) >= 16 ? sender : null;
}

export async function productAlertOptions(item: Product) {
  if (!ready()) return null;
  const prefs = await readSmsPreferences(getStore().id);
  const stock = canRequestAlert("stock", item, prefs);
  const price = canRequestAlert("price", item, prefs) ? currentTetri(item.price) : null;
  return stock || price ? { stock, price } : null;
}

export async function requestProductAlert(input: {
  productId: string; kind: string; phone: string; consent: boolean; ip: string; threshold: number;
}) {
  const { productId, kind } = input;
  const sender = ready();
  const store = getStore();
  const phone = normalizePhone(input.phone);
  if (!sender || !input.consent || input.phone.length > 28 || !/^[+()\d -]+$/.test(input.phone) ||
      !phone || !/^\+9955\d{8}$/.test(phone) || !catalogProductIdPattern.test(productId) ||
      (kind !== "stock" && kind !== "price")) return;
  const item = (await readPublication()).products.find(p => p.id === productId);
  if (!item || (kind === "price" && currentTetri(item.price) !== input.threshold)) return;

  const db = await getDb();
  const fingerprint = (field: string, value: string) =>
    createHmac("sha256", process.env.SESSION_SECRET!).update(JSON.stringify([store.id, field, value])).digest("hex");
  const phoneHash = fingerprint("phone", phone), ipHash = fingerprint("ip", input.ip);
  const token = randomBytes(24).toString("base64url");
  const hash = tokenHash(token);

  // Serialize only the quota check and insertion. Never hold a database lock while calling SMSOffice.
  const permitted = await db.transaction(async tx => {
    await tx.execute(sql`select store_id from sms_preferences where store_id=${store.id} for update`);
    const prefs = await readSmsPreferences(store.id, tx);
    if (!canRequestAlert(kind, item, prefs)) return false;
    const { rows } = await tx.execute(sql`
      insert into sms_product_alerts(token_hash,store_id,product_id,kind,price_tetri,phone,phone_hash,ip_hash)
      select ${hash},${store.id},${productId},${kind},${kind === "price" ? input.threshold : null}::integer,${phone},${phoneHash},${ipHash}
      from sms_product_alerts where store_id=${store.id} and created_at > now() - interval '1 day'
      having count(*) < 120
        and count(*) filter (where created_at > now() - interval '1 hour') < 30
        and count(*) filter (where ip_hash=${ipHash} and created_at > now() - interval '1 hour') < 8
        and count(*) filter (where phone_hash=${phoneHash}) < 4
        and count(*) filter (where phone_hash=${phoneHash} and created_at > now() - interval '2 minutes') = 0
      returning token_hash`);
    return rows.length === 1;
  });
  if (!permitted) return;
  const label = kind === "stock" ? "მარაგი" : "ფასი";
  const brand = store.id === "rodo" ? "RODO" : store.shortName;
  const text = `${brand} · ${label}. დაადასტურეთ მოთხოვნა 15 წუთში ან გააუქმეთ. ${siteUrl()}/sms-alert#${token}`;
  const result = await sender.send(phone, prepareSmsText(text));
  if (!result.ok) await db.execute(sql`update sms_product_alerts set status='failed',phone=null
      where token_hash=${hash} and store_id=${store.id} and status='pending'`);
}

/** Token possession proves control of this destination. Reading the private page never opts anyone in. */
export async function manageProductAlert(token: string, action: "view" | "confirm" | "cancel"): Promise<AlertView> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token) || !["view", "confirm", "cancel"].includes(action)) return expired;
  const store = getStore().id, db = await getDb(), hash = tokenHash(token);
  const products = action === "cancel" ? [] : (await readPublication()).products;
  return db.transaction(async tx => {
    if (action === "confirm") await tx.execute(sql`select store_id from sms_preferences where store_id=${store} for update`);
    const row = (await tx.execute<AlertRow>(sql`select * from sms_product_alerts
      where token_hash=${hash} and store_id=${store} and expires_at > now() for update`)).rows[0];
    if (!row) return expired;
    if (row.status === "cancelled") return { state: "cancelled" };
    if (row.status !== "active" && row.status !== "pending") return { state: "finished" };
    if (action === "cancel") {
      await tx.execute(sql`update sms_product_alerts set status='cancelled',phone=null where token_hash=${hash}`);
      return { state: "cancelled" };
    }

    const item = products.find(p => p.id === row.product_id && p.visible);
    const details = { product: item?.name, kind: row.kind, price: formatTetri(row.price_tetri) ?? undefined };
    if (row.status === "active") return { state: "active", ...details };
    const prefs = await readSmsPreferences(store, tx);
    if (!item || !ready() || !canRequestAlert(row.kind, item, prefs) ||
        (row.kind === "price" && currentTetri(item.price) !== row.price_tetri)) return { state: "unavailable" };
    if (action === "view") return { state: "pending", ...details };

    // A new verification supersedes older links without making two active subscriptions.
    await tx.execute(sql`update sms_product_alerts set status='cancelled',phone=null
      where store_id=${store} and phone_hash=${row.phone_hash} and product_id=${row.product_id} and kind=${row.kind}
      and token_hash<>${hash} and status in ('active','pending')`);
    await tx.execute(sql`update sms_product_alerts set status='active',verified_at=now(),expires_at=now()+interval '90 days'
      where token_hash=${hash} and status='pending'`);
    return { state: "active", ...details };
  });
}

/** Claim once before the network call. An ambiguous provider timeout must not result in a second offer. */
export async function processProductAlerts(now = new Date()) {
  const db = await getDb(), store = getStore().id;
  await db.execute(sql`update sms_product_alerts set phone=null where store_id=${store} and phone is not null
    and expires_at <= now()`);
  await db.execute(sql`delete from sms_product_alerts where store_id=${store} and created_at < now()-interval '1 day'
    and (expires_at <= now() or status not in ('active','pending'))`);
  const sender = ready();
  if (!reminderHours(now) || !sender) return;
  const prefs = await readSmsPreferences(store);
  if (!prefs.enabled || !prefs.activeSince) return;
  const { rows } = await db.execute<AlertRow>(sql`select token_hash,product_id,kind,price_tetri from sms_product_alerts
    where store_id=${store} and status='active' and expires_at > now() and verified_at >= ${prefs.activeSince.toISOString()}::timestamptz
    order by verified_at`);
  if (!rows.length) return;
  const byId = new Map((await readPublication()).products.map(p => [p.id, p]));
  let sent = 0;
  for (const row of rows) {
    if (sent >= 10) break;
    const item = byId.get(row.product_id);
    if (!item || prefs.disabled?.includes(row.kind) || !productAlertDue(row.kind, item, row.price_tetri)) continue;
    const text = renderSms(row.kind, store, prefs, {
      product: item.name.replace(/\s+/g, " ").slice(0, 64),
      price: formatTetri(currentTetri(item.price))!,
      link: siteUrl() + "/p/" + encodeURIComponent(item.slug),
    });
    const claim = await db.execute<{phone: string}>(sql`update sms_product_alerts set status='claimed'
      where token_hash=${row.token_hash} and store_id=${store} and status='active' and expires_at > now() and phone is not null
      and exists (select 1 from sms_preferences where store_id=${store} and config->'enabled'='true'::jsonb
        and enabled_since <= verified_at and not coalesce(config->'disabled' ? ${row.kind},false))
      returning phone`);
    const phone = claim.rows[0]?.phone;
    if (!phone) continue;
    sent++;
    const result = await sender.send(phone, prepareSmsText(text + " · ერთჯერადი SMS"), { optional: true });
    await db.execute(sql`update sms_product_alerts set status=${result.ok ? "sent" : "failed"},phone=null
      where store_id=${store} and token_hash=${row.token_hash} and status='claimed'`);
  }
}
