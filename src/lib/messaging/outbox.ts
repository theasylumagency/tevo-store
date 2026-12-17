import "server-only";
import { deliveryDestination } from "@/lib/delivery/sync";
import { sql, and, asc, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Order } from "@/db/schema";
import { getStore } from "@/config/store";
import { pickupNotice } from "@/lib/orders/presentation";
import { readStoreSettings, storeProfileFromSettings } from "@/lib/settings";
import { activeChats, sendTelegram, setChatActive, telegramConfigured } from "@/lib/telegram";
import { buildMessages, type MessageEvent } from "./templates";
import { getSmsSender, type SendResult } from "./sms";
import { markDateIncluded, enqueueOrderSms, prepareOrderSms } from "./order-sms";
import { orderSmsKind } from "./policy";
import { isScheduleCurrent } from "./schedules";
import { emailEligible, getEmailSender } from "./email";

const { notifications, orderItems, orders } = schema;
const MAX_ATTEMPTS = 6;
const BACKOFF_MIN = [1, 5, 30, 120, 720];   // minutes after attempt 1, 2, 3…
const MINUTE_MS = Number(process.env.NOTIFY_BACKOFF_SCALE_MS ?? 60_000);   // tests set 0

/** Turn an order event into queued messages. Duplicates (same order, event, channel, recipient) are ignored. */
export async function enqueue(event: MessageEvent, order: Order) {
  if (order.storeId!==getStore().id || event==="payment_failed") return [];
  const db = await getDb();
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(orderItems.id);
  const { settings } = await readStoreSettings();
  const store = storeProfileFromSettings(getStore(), settings);
  const telegram = settings.staff.telegram && telegramConfigured() ? (await activeChats()).map((c) => c.chatId) : [];
  const [document] = order.customerEmail ? await db.select({ body: schema.orderDocuments.body }).from(schema.orderDocuments)
    .where(eq(schema.orderDocuments.orderId, order.id)) : [];
  const msgs = buildMessages(event, order, items, store, { emails: settings.staff.emails, telegram }, document?.body);
  const kind=orderSmsKind(event,order);
  const smsIds=kind ? await enqueueOrderSms(db,order,kind,{dedupe:"full"}).catch(()=>{
    console.error("Order SMS queue unavailable",order.number);
    return [];
  }) : [];
  if (!msgs.length) return smsIds;
  const rows = await db.insert(notifications).values(msgs.map((m) => ({
    orderId: order.id, event, channel: m.channel, audience: m.audience, recipient: m.recipient,
    subject: m.subject ?? null, body: m.body, html: m.html ?? null,
    link: m.link ?? null,
    status: "queued", dedupeKey: m.dedupe,
  }))).onConflictDoNothing({ target: notifications.dedupeKey }).returning({ id: notifications.id });
  return [...smsIds,...rows.map((r) => r.id)];
}

/**
 * Send what is due. Rows are claimed atomically (status → sending), so two runners never send the same message.
 * Only email and Telegram are requeued after a crash.
 */
export async function dispatch(ids?: number[], limit = 50) {
  const db = await getDb();
  const now = new Date();
  const stale = new Date(now.getTime() - 10 * 60_000);
  // The gateway cannot guarantee idempotency after an interrupted HTTP request.
  await db.update(notifications).set({status:"failed",attempts:MAX_ATTEMPTS,lastError:"SMS result unknown, check provider"})
    .where(and(eq(notifications.status,"sending"),eq(notifications.channel,"sms"),lte(notifications.nextAttemptAt,stale),
      inArray(notifications.orderId,db.select({id:orders.id}).from(orders).where(eq(orders.storeId,getStore().id)))));
  // A confirmed date may be due in the very same batch as a departure.
  // Leave it unclaimed until the consolidated message has been accepted.
  const dateUnpaired=sql`(${notifications.event}<>'sms_date' OR NOT EXISTS (
    SELECT 1 FROM notifications t WHERE t.dedupe_key=${notifications.orderId}::text||':sms:transit:full'
      AND (t.status IN ('queued','sending') OR (t.status='failed' AND t.attempts < ${MAX_ATTEMPTS} AND t.next_attempt_at<=now()))
  ))`;
  const due = and(dateUnpaired,or(
    and(inArray(notifications.status, ["queued", "failed"]), lte(notifications.nextAttemptAt, now), lt(notifications.attempts, MAX_ATTEMPTS)),
    and(eq(notifications.status, "sending"), inArray(notifications.channel,["email","telegram"]), lte(notifications.nextAttemptAt, stale)),
  ));
  const candidates = await db.select({ id: notifications.id }).from(notifications)
    .leftJoin(orders,eq(orders.id,notifications.orderId))
    .where(and(or(isNull(notifications.orderId),eq(orders.storeId,getStore().id)),due,ids?.length?inArray(notifications.id,ids):undefined)).orderBy(asc(notifications.id)).limit(limit);
  if (!candidates.length) return { sent: 0, failed: 0 };

  const claimed = await db.update(notifications).set({ status: "sending", nextAttemptAt: now })
    .where(and(inArray(notifications.id, candidates.map((c) => c.id)), due)).returning();

  let sent = 0, failed = 0;
  for (const n of claimed) {
    let result: SendResult;
    let combined:string|undefined;
    try {
      if (n.channel === "telegram") {
        if (!telegramConfigured()) result = { ok: true, provider: "off", error: "Telegram not configured" };
        else {
          const r = await sendTelegram(n.recipient, n.body, n.link);
          result = r.ok ? { ok: true, provider: "telegram", ref: String((r.result as { message_id?: number })?.message_id ?? "") }
                        : { ok: false, provider: "telegram", error: `${r.error_code ?? ""} ${r.description ?? ""}`.trim() };
          // bot blocked / removed from the group: stop sending there instead of retrying for hours
          if (!r.ok && (r.error_code === 403 || /chat not found/i.test(r.description ?? ""))) {
            await setChatActive(n.recipient, false);
            await db.update(notifications).set({ status: "skipped", attempts: n.attempts + 1, provider: "telegram",
              lastError: `chat disconnected: ${r.description ?? ""}`.slice(0, 500) }).where(eq(notifications.id, n.id));
            continue;
          }
        }
      } else if (n.channel === "sms") {
        const sms = getSmsSender();
        const prepared=sms && await prepareOrderSms(n);
        if (!sms || !prepared) {
          await db.update(notifications).set({status:"skipped",lastError:sms?"SMS disabled, expired or no longer applicable":"SMS not configured"})
            .where(eq(notifications.id,n.id));
          continue;
        }
        combined=prepared.combined;
        result=await sms.send(n.recipient,prepared.body,{optional:prepared.optional,reference:getStore().id+"-"+n.id});
      } else {
        if (!emailEligible(n.createdAt)) {
          await db.update(notifications).set({status:"skipped", lastError:"Before email activation or invalid cutoff"})
            .where(eq(notifications.id,n.id));
          continue;
        }
        if (n.orderId && n.audience === "customer" && !n.shipmentMeta) {
          // A retry may outlive a pickup, cancellation or contact correction.
          // Purchase receipts stay valid when the same buyer's order moves on.
          const [order] = await db.select().from(orders).where(and(eq(orders.id,n.orderId),eq(orders.storeId,getStore().id)));
          if (!order || n.recipient !== order.customerEmail ||
              (n.event === "status_changed" && n.dedupeKey === `${order.id}:status_ready_for_pickup:email:${n.recipient}` && pickupNotice(order)) ||
              (n.event === "status_changed" && n.dedupeKey !== `${order.id}:status_${order.status}:email:${n.recipient}` &&
                !(["ready_for_pickup","shipped","completed"].includes(order.status) &&
                  n.dedupeKey === `${order.id}:status_confirmed:email:${n.recipient}`)) ||
              (n.event === "delivery_date" && !await isScheduleCurrent(n,order))) {
            await db.update(notifications).set({status:"skipped",lastError:"Order state or recipient changed"}).where(eq(notifications.id,n.id));
            continue;
          }
        }
        const recipient=n.shipmentMeta ? await deliveryDestination(n) : n.recipient;
        if(!recipient) {
          await db.update(notifications).set({status:"skipped",lastError:"Delivery state or recipient changed"}).where(eq(notifications.id,n.id));
          continue;
        }
        const mail = getEmailSender();
        result = mail ? await mail.send({ to: recipient, subject: n.subject ?? "", text: n.body, html: n.html })
                      : { ok: true, provider: "off", error: "e-mail not configured" };
      }
    } catch (e) {
      result = { ok: false, provider: "config", error: n.channel==="sms"?"SMS configuration error":n.channel==="email"?"Email configuration error":String(e) };
    }
    const attempts = n.attempts + 1;
    if (result.ok) {
      if(result.provider!=="off")sent++;
      await db.update(notifications).set({ status: result.provider === "off" ? "skipped" : "sent", attempts, sentAt: result.provider==="off"?null:new Date(),
        provider: result.provider, providerRef: result.ref ?? null, lastError: result.provider === "off" ? (result.error ?? "off") : null }).where(eq(notifications.id, n.id));
      if(combined)await markDateIncluded(combined);
    } else {
      failed++;
      const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
      await db.update(notifications).set({ status: "failed", attempts:result.retryable===false ? MAX_ATTEMPTS : attempts, provider: result.provider,
        lastError: (result.error ?? "").slice(0, 500), nextAttemptAt: new Date(Date.now() + wait * MINUTE_MS) })
        .where(eq(notifications.id, n.id));
      console.warn(JSON.stringify({ notification: n.id, channel: n.channel, attempt: attempts, error: result.error }));
    }
  }
  return { sent, failed };
}

export async function notificationsForOrder(orderId: string) {
  const db = await getDb();
  return db.select().from(notifications).where(eq(notifications.orderId, orderId)).orderBy(asc(notifications.id));
}
