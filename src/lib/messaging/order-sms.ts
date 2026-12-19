import "server-only";
import { and, desc, eq, gt, inArray, like, or, sql } from "drizzle-orm";
import { getDb, schema, type StoreDatabase } from "@/db";
import type { Notification, Order } from "@/db/schema";
import { getStore } from "@/config/store";
import { formatTetri } from "@/lib/money";
import { pickupNotice } from "@/lib/orders/presentation";
import { isSandboxBank } from "@/lib/payments/providers";
import { isShipmentSmsCurrent } from "@/lib/delivery/shipment-sms";
import { shortLink } from "./templates";
import { prepareSmsText } from "./sms";
import { isSmsEnabled, renderSms, smsKinds, type SmsKind, type SmsPreferences } from "./policy";
import { readSmsPreferences } from "./preferences";
import { isScheduleCurrent, readDeliveryDate } from "./schedules";

const { notifications,orders } = schema;
type Writer = Pick<StoreDatabase,"insert"|"select"|"execute"|"update">;
type Detail = { dedupe:string; meta?:Notification["shipmentMeta"]; values?: Record<string,string> };

// A split shipment may already be moving while the overall order is still "confirmed".
function awaitingFulfilment(order:Order) {
  const snapshot=order.shipmentSnapshot;
  return ["new","confirmed"].includes(order.status) && (!snapshot || (
    ["received","preparing"].includes(snapshot.summary) && !snapshot.cancellations?.length &&
    !snapshot.shipments.some(s=>s.status!=="preparing" || s.issue) &&
    !snapshot.changes?.some(c=>c.kind==="pickup" && ["approved","applied"].includes(c.state))
  ));
}
function nextStep(order:Order,kind:SmsKind,prefs:SmsPreferences) {
  if((kind!=="cash" && kind!=="paid") || !awaitingFulfilment(order))return "";
  if(order.deliveryMethod==="pickup"){
    if(!isSmsEnabled("ready",prefs))return "მოსვლამდე დაგვიკავშირდით.";
    return order.storeId==="rodo" && kind==="cash" ? "დაელოდეთ SMS-ს." : "მოსვლამდე დაელოდეთ SMS-ს.";
  }
  if(order.storeId==="rodo" && kind==="cash" && !prefs.templates?.cash)return "";
  return isSmsEnabled("transit",prefs) ? "გაგზავნისას მოგწერთ." : "";
}
function orderBody(order:Order,kind:SmsKind,prefs:SmsPreferences,values:Record<string,string>={}) {
  if (isSandboxBank(order.bankProvider)) {
    const label = order.paymentMethod === "installment" ? "სატესტო განვადება" : "სატესტო გადახდა";
    const detail = kind === "paid" ? "თანხა არ ჩამოგჭრიათ." : "სტატუსი შეიცვალა.";
    return prepareSmsText(`${label} №${order.number}. ${detail} ${shortLink(order)}`);
  }
  const pickup=order.deliveryMethod==="pickup";
  const warehouse=pickup ? order.pickupPoint?.name.trim() : "";
  const amount=formatTetri(order.total)!;
  const due=order.deliveryFee===null ? "თანხას ტელეფონით დავაზუსტებთ."
    : (pickup?"გატანისას":"ჩაბარებისას")+(order.storeId==="agrotrade"?" გადასახდელია ":" ")+amount+".";
  return prepareSmsText(renderSms(kind,order.storeId,prefs,{
    number:order.number!, link:shortLink(order), part:"შეკვეთა", amount,
    payment:order.paymentMethod==="installment"?"განვადება დადასტურდა. თანხა":"გადახდილია",
    due, next:nextStep(order,kind,prefs),
    warehouse:warehouse ? warehouse.replace(/[.]+$/,"")+"." : "",
    date:"",...values,
    ...(pickup && kind==="issue" ? {issue:"მოსვლამდე დაგვიკავშირდით."} : {}),
  }));
}
export async function enqueueOrderSms(tx:Writer,order:Order,kind:SmsKind,detail:Detail) {
  if(order.storeId!==getStore().id || !order.number || !order.shortCode || !/^\+9955\d{8}$/.test(order.customerPhone))return [];
  const prefs=await readSmsPreferences(order.storeId,tx);
  if(!isSmsEnabled(kind,prefs,order.createdAt))return [];
  let dedupeKey=[order.id,"sms",kind,detail.dedupe].join(":");
  if(kind==="ready" && detail.meta) {
    // A hold may interrupt an earlier pickup invitation. Only renew it after
    // a warning reached this buyer or the original invitation was suppressed.
    const scope=and(eq(notifications.orderId,order.id),eq(notifications.recipient,order.customerPhone));
    const [prior]=await tx.select({id:notifications.id,status:notifications.status}).from(notifications)
      .where(and(scope,or(eq(notifications.dedupeKey,dedupeKey),like(notifications.dedupeKey,dedupeKey+":resume:%"))))
      .orderBy(desc(notifications.id)).limit(1);
    if(prior) {
      if(prior.status==="sent") {
        const [warning]=await tx.select({id:notifications.id}).from(notifications).where(and(scope,
          eq(notifications.event,"sms_issue"),eq(notifications.status,"sent"),gt(notifications.id,prior.id))).limit(1);
        if(!warning)return [];
      } else if(prior.status!=="skipped") return [];
      dedupeKey+=":resume:"+prior.id;
    }
  }
  const rows=await tx.insert(notifications).values({
    orderId:order.id,event:"sms_"+kind,channel:"sms",audience:"customer",recipient:order.customerPhone,
    body:orderBody(order,kind,prefs,detail.values),shipmentMeta:detail.meta,
    status:"queued",dedupeKey,
    // Give the next Khidi poll a chance to combine a newly entered date with dispatch.
    nextAttemptAt:kind==="date" ? sql`now()+interval '75 seconds'` : sql`now()`,
  }).onConflictDoNothing({target:notifications.dedupeKey}).returning({id:notifications.id});
  return rows.map(r=>r.id);
}

/** Reload after claiming the row. A pre-upgrade event, stale date or withdrawn consent never goes out. */
export async function prepareOrderSms(n:Notification) {
  const kind=smsKinds.find(k=>n.event==="sms_"+k);
  if(!n.orderId || !kind || n.audience!=="customer" || kind==="price" || kind==="stock")return null;
  const db=await getDb();
  const [order]=await db.select().from(orders).where(and(eq(orders.id,n.orderId),eq(orders.storeId,getStore().id)));
  if(!order || !order.shortCode || n.recipient!==order.customerPhone)return null;
  const prefs=await readSmsPreferences(order.storeId,db);
  if(!isSmsEnabled(kind,prefs,order.createdAt) || !isSmsEnabled(kind,prefs,n.createdAt))return null;
  if(n.shipmentMeta){
    if(!isShipmentSmsCurrent(n,order))return null;
  }else if(kind==="date" || kind==="service" || kind==="warranty"){
    if(!await isScheduleCurrent(n,order))return null;
  }else if(kind==="cancelled"){
    if(order.status!=="cancelled")return null;
  }else{
    if(["cancelled","pending_payment"].includes(order.status) || order.paymentStatus==="refunded")return null;
    if(kind==="paid" && (order.paymentStatus!=="paid" || order.paymentMethod==="cash"))return null;
    if(kind==="cash" && (order.paymentMethod!=="cash" || order.paymentStatus!=="unpaid" || !awaitingFulfilment(order)))return null;
    if(kind==="ready" && (order.status!=="ready_for_pickup" || pickupNotice(order)))return null;
    if(kind==="transit" && order.status!=="shipped")return null;
    if(kind==="issue" || kind==="refund")return null;
  }
  const optional=kind==="service" || kind==="warranty";
  if(kind==="transit" && n.dedupeKey===order.id+":sms:transit:full" && isSmsEnabled("date",prefs)){
    const date=await readDeliveryDate(db,order);
    const key=order.id+":sms:date:0:"+date?.revision;
    const [pending]=date ? await db.select({id:notifications.id}).from(notifications)
      .where(and(eq(notifications.dedupeKey,key),inArray(notifications.status,["queued","failed"]))) : [];
    if(date && pending){
      const body=orderBody(order,kind,prefs,{date:" მიწოდების დღეა "+date.formatted+"."});
      await db.update(notifications).set({body}).where(eq(notifications.id,n.id));
      return {body,optional,combined:key};
    }
  }
  // Refresh instructions and the combined date on retry. A late receipt must not
  // tell the customer to wait if their parcel is already ready or on the road.
  if(kind==="cash" || kind==="paid" || (kind==="transit" && n.dedupeKey===order.id+":sms:transit:full")){
    const body=orderBody(order,kind,prefs);
    if(n.body!==body)await db.update(notifications).set({body}).where(eq(notifications.id,n.id));
    return {body,optional};
  }
  return {body:n.body,optional};
}
export async function markDateIncluded(key:string) {
  const db=await getDb();
  await db.update(notifications).set({status:"skipped",lastError:"Included in shipment SMS"})
    .where(and(eq(notifications.dedupeKey,key),inArray(notifications.status,["queued","failed"])));
}
