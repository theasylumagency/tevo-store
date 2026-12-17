import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema, type StoreDatabase } from "@/db";
import type { Order } from "@/db/schema";
import type { Tx } from "@/lib/catalog/lock";
import { getStore } from "@/config/store";
import { storeProfileFromSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site";
import { deliveryMailHtml, emailBrand } from "./templates";
import { isSmsEnabled } from "./policy";
import { readSmsPreferences } from "./preferences";
import { getSmsSender } from "./sms";
import { enqueueOrderSms } from "./order-sms";
import { dayLabel, localDay, addDays, deliveryEligible, reminderEligible, reminderHours,
  scheduleLabels, validScheduleDay, type ScheduleKind } from "./schedule-rules";

const { orders, orderItems, notifications } = schema;
type Reader = Pick<StoreDatabase, "execute">;
type Schedule = { kind: ScheduleKind; item: number; day: string | null; revision: number; opted: boolean; queued: boolean };
const columns = sql`kind, item_id as item, to_char(due_on,'YYYY-MM-DD') as day, revision, opted_in as opted, queued_at is not null as queued`;
const scoped = (order: Order) => sql`store_id=${getStore().id} AND order_id=${order.id}`;

export async function schedulesForOrder(tx: Reader, order: Order) {
  if (order.storeId !== getStore().id) return [];
  return (await tx.execute<Schedule>(sql`SELECT ${columns} FROM sms_schedules WHERE ${scoped(order)}`)).rows;
}

export async function readDeliveryDate(tx: Reader, order: Order) {
  if (order.storeId !== getStore().id || !deliveryEligible(order)) return null;
  const { rows: [row] } = await tx.execute<Schedule>(sql`SELECT ${columns} FROM sms_schedules
    WHERE ${scoped(order)} AND kind='date' AND due_on>=${localDay()}::date`);
  return row?.day ? {day: row.day, revision: row.revision, formatted: dayLabel(row.day)} : null;
}

/** A new delay or destination change invalidates the previous promise, including queued retries. */
export async function invalidateDeliveryDate(tx: Reader, order: Order) {
  if (order.storeId !== getStore().id) return;
  await tx.execute(sql`UPDATE sms_schedules SET due_on=NULL, revision=revision+1
    WHERE ${scoped(order)} AND kind='date' AND due_on IS NOT NULL`);
}

async function queueDay(tx: Tx, order: Order, day: string, revision: number, correction: boolean) {
  const date = dayLabel(day);
  await enqueueOrderSms(tx, order, "date", { dedupe: "0:" + revision, values: { date, change: correction ? "ახალი" : "" } });
  if (!order.customerEmail) return;
  const base = getStore();
  const [settings] = await tx.select({ data: schema.storeSettings.data }).from(schema.storeSettings)
    .where(eq(schema.storeSettings.storeId, base.id));
  const store = storeProfileFromSettings(base, settings?.data);
  const link = siteUrl() + "/order/" + order.number + "?t=" + encodeURIComponent(order.accessToken);
  const subject = [emailBrand(store), order.number, correction ? "მიწოდების დღე შეიცვალა" : "მიწოდების დღე დადასტურდა"].join(" · ");
  const body = correction
    ? "მიწოდების ახალი თარიღია " + date + ". თუ ეს დღე არ გაწყობთ, გთხოვთ, დაგვიკავშირდეთ."
    : "მიწოდების შეთანხმებული თარიღია " + date + ". თუ მისამართის ან თარიღის შეცვლა გსურთ, გთხოვთ, დაგვიკავშირდეთ.";
  await tx.insert(notifications).values({ orderId:order.id, event:"delivery_date", channel:"email", audience:"customer",
    recipient:order.customerEmail, subject, body:body+"\n"+link, html:deliveryMailHtml(store,subject,body,link),
    status:"queued", dedupeKey:[order.id,"email","date",0,revision].join(":") }).onConflictDoNothing();
}

type Change = { number:string; kind:ScheduleKind; item:number; revision:number } &
  ({action:"confirm"; actor:string; day:string} | {action:"subscribe"|"withdraw"; token:string});

/** Caller authorizes staff via requireAdmin or validates the private order token. All writers lock the order first. */
export async function saveSchedule(input: Change) {
  const { number, kind, item, revision } = input;
  const db = await getDb();
  return db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.storeId,getStore().id),eq(orders.number,number))).for("update");
    if (!order || (input.action !== "confirm" && order.accessToken !== input.token)) return "შეკვეთა ვერ მოიძებნა.";
    const old = (await schedulesForOrder(tx,order)).find(s => s.kind===kind && s.item===item);
    if (input.action !== "withdraw" && (old?.revision ?? 0) !== revision) return "მონაცემი შეიცვალა. განაახლეთ გვერდი.";
    if (input.action !== "withdraw") {
      const [pending] = await tx.select({id:schema.payments.id}).from(schema.payments)
        .where(and(eq(schema.payments.orderId,order.id),eq(schema.payments.hubPending,true))).limit(1);
      if (pending) return "ჯერ შეკვეთის დადასტურებას დაელოდეთ.";
    }
    const [line] = item ? await tx.select().from(orderItems).where(and(eq(orderItems.orderId,order.id),eq(orderItems.id,item))) : [];
    if (kind === "date" ? (input.action!=="confirm" || item!==0 || !deliveryEligible(order)) : !line) {
      return "შეკვეთისთვის ეს თარიღი მიუწვდომელია.";
    }
    if (input.action !== "withdraw" && line && !reminderEligible(order,line)) return "ამ ნივთისთვის შეხსენება მიუწვდომელია.";
    const next = (old?.revision ?? 0) + 1;
    const title = [line?.name,scheduleLabels[kind]].filter(Boolean).join(" · ");
    if (input.action === "confirm") {
      if (!validScheduleDay(input.day,kind)) return "შეამოწმეთ თარიღი.";
      if (old?.day === input.day) return "თარიღი უცვლელია.";
      await tx.execute(sql`INSERT INTO sms_schedules (store_id,order_id,kind,item_id,due_on)
        VALUES (${order.storeId},${order.id},${kind},${item},${input.day}::date)
        ON CONFLICT (store_id,order_id,kind,item_id) DO UPDATE
        SET due_on=excluded.due_on, revision=${next}, queued_at=NULL,
          opted_in=sms_schedules.opted_in AND sms_schedules.queued_at IS NULL`);
      if (kind === "date") await queueDay(tx,order,input.day,next,!!old?.day);
      await tx.insert(schema.orderEvents).values({orderId:order.id, type:"schedule", actor:input.actor,
        note:title+" · "+dayLabel(input.day)});
      return "თარიღი შენახულია.";
    }
    const opt = input.action === "subscribe";
    if (opt === !!old?.opted) return opt ? "შეხსენება ჩართულია." : "შეხსენება გამორთულია.";
    if (opt && (old?.queued || (old?.day && old.day<=localDay()) || !getSmsSender()
      || !isSmsEnabled(kind,await readSmsPreferences(order.storeId,tx),order.createdAt))) return "შეხსენება ამჟამად მიუწვდომელია.";
    await tx.execute(sql`INSERT INTO sms_schedules (store_id,order_id,kind,item_id,opted_in,consent_at)
      VALUES (${order.storeId},${order.id},${kind},${item},${opt},now())
      ON CONFLICT (store_id,order_id,kind,item_id) DO UPDATE
      SET opted_in=excluded.opted_in, consent_at=now(), revision=${next}`);
    await tx.insert(schema.orderEvents).values({orderId:order.id, type:"reminder", actor:"customer",
      note:title+(opt ? " · SMS შეხსენება მოითხოვა" : " · SMS შეხსენება გააუქმა")});
    return opt ? "შეხსენება ჩართულია." : "შეხსენება გამორთულია.";
  });
}

/** No inferred warranty lengths or maintenance intervals. One reminder in the week before the confirmed date. */
export async function processReminders(now = new Date()) {
  if (!reminderHours(now) || !getSmsSender()) return;
  const db = await getDb(), store = getStore(), today = localDay(now);
  const prefs = await readSmsPreferences(store.id,db);
  if (!prefs.enabled || !prefs.activeSince) return;
  const kinds = (["service","warranty"] as const).filter(kind=>isSmsEnabled(kind,prefs));
  if (!kinds.length) return;
  const batch = await db.execute<{ id:string }>(sql`SELECT DISTINCT s.order_id AS id FROM sms_schedules s
    JOIN orders o ON o.id=s.order_id AND o.store_id=s.store_id
    WHERE s.store_id=${store.id} AND s.opted_in AND s.queued_at IS NULL
      AND s.kind IN (${sql.join(kinds.map(kind=>sql`${kind}`),sql`,`)})
      AND s.due_on>${today}::date AND s.due_on<=${addDays(today,7)}::date
      AND o.status='completed' AND o.created_at>=${prefs.activeSince.toISOString()}::timestamptz
    ORDER BY id LIMIT 25`);
  for (const {id} of batch.rows) {
    await db.transaction(async tx => {
      const [order] = await tx.select().from(orders).where(and(eq(orders.id,id),eq(orders.storeId,store.id))).for("update");
      if (!order || order.status!=="completed") return;
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId,id));
      for (const row of await schedulesForOrder(tx,order)) {
        if (row.kind==="date" || !kinds.includes(row.kind) || !row.opted || row.queued || !row.day || row.day<=today || row.day>addDays(today,7)) continue;
        const line = items.find(i => i.id===row.item);
        if (line && reminderEligible(order,line) && isSmsEnabled(row.kind,prefs,order.createdAt)) {
          await enqueueOrderSms(tx,order,row.kind,{dedupe:[row.item,row.revision].join(":"),
            values:{date:dayLabel(row.day),product:line.name}});
        }
        await tx.execute(sql`UPDATE sms_schedules SET queued_at=now() WHERE ${scoped(order)}
          AND kind=${row.kind} AND item_id=${row.item} AND revision=${row.revision}`);
      }
    });
  }
}

export async function isScheduleCurrent(n:typeof notifications.$inferSelect,order:Order) {
  if (order.storeId!==getStore().id || order.id!==n.orderId) return false;
  const db = await getDb();
  if (n.event==="delivery_date" || n.event==="sms_date") {
    const entry = await readDeliveryDate(db,order);
    return !!entry && n.recipient===(n.channel==="sms" ? order.customerPhone : order.customerEmail)
      && n.dedupeKey===[order.id,n.channel,"date",0,entry.revision].join(":");
  }
  if (order.status!=="completed" || n.channel!=="sms" || n.recipient!==order.customerPhone) return false;
  const row = (await schedulesForOrder(db,order)).find(s => s.kind!=="date" && n.event==="sms_"+s.kind && s.opted && s.queued && s.day && s.day>localDay()
    && n.dedupeKey===[order.id,"sms",s.kind,s.item,s.revision].join(":"));
  if (!row) return false;
  const [line] = await db.select().from(orderItems).where(and(eq(orderItems.orderId,order.id),eq(orderItems.id,row.item)));
  return !!line && reminderEligible(order,line);
}
