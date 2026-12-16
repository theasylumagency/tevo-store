import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb, schema } from "@/db";
import type { Tx } from "@/lib/catalog/lock";
import { storeProfileFromSettings } from "@/lib/settings";
import { deliveryMailHtml, emailBrand } from "@/lib/messaging/templates";
import { validRefundUpdate, refundedTetri } from "@/lib/orders/settlement";
import { formatTetri } from "@/lib/money";
import { enqueueOrderSms } from "@/lib/messaging/order-sms";
import { invalidateDeliveryDate } from "@/lib/messaging/schedules";
import { siteUrl } from "@/lib/site";
import { deliveryResource } from "./remote";
import { shipmentSmsEvents } from "./shipment-sms";
import { changeKindText,changeStateText,deliverySnapshot, issueText, refundText, stateText, type ShipmentSnapshot } from "./shipment";

const {orders,orderItems,showcaseCheckouts:attempts,notifications,staffAccounts:staff,storeCatalogs}=schema;
type Shipment=ShipmentSnapshot["shipments"][number];
export async function deliveryRecipients(tx:Tx,storeId:string,exception:boolean) {
  const members=await tx.select().from(staff).where(and(eq(staff.storeId,storeId),eq(staff.status,"active")));
  let selected=members.filter(m=>m.deliveryMode==="all" || (exception && m.deliveryMode==="exceptions"));
  if(!selected.length && exception) {
    const [catalog]=await tx.select({owner:storeCatalogs.deliveryOwner}).from(storeCatalogs).where(eq(storeCatalogs.storeId,storeId));
    selected=members.filter(m=>m.id===catalog?.owner && m.role==="admin");
  }
  const seen=new Set<string>();
  return selected.flatMap(m=>{
    const email=(m.deliveryEmail||m.email).toLowerCase();
    if(seen.has(email)) return [];
    seen.add(email);return [{account:m.id,email}];
  });
}

async function project(tx:Tx,id:string,snapshot:ShipmentSnapshot) {
  const base=getStore();
  const [settings]=await tx.select({data:schema.storeSettings.data}).from(schema.storeSettings).where(eq(schema.storeSettings.storeId,base.id));
  const store=storeProfileFromSettings(base,settings?.data);
  const brand=emailBrand(store);
  const [order]=await tx.select().from(orders).where(and(eq(orders.id,id),eq(orders.storeId,store.id))).for("update");
  if(!order) return;
  const before=order.shipmentSnapshot;
  if(before?.shipments.some(old=>!snapshot.shipments.some(s=>s.id===old.id && s.revision>=old.revision))) return;
  const refunds=snapshot.refunds??[];
  if (!validRefundUpdate(before?.refunds ?? [], refunds, order.total)) return;
  const cancellations=snapshot.cancellations??[];
  if(before?.cancellations?.some(old=>!cancellations.some(c=>c.id===old.id)))return;
  const newCancellations=cancellations.filter(c=>!before?.cancellations?.some(old=>old.id===c.id));
  const changes=snapshot.changes??[];
  if(before?.changes?.some(old=>!changes.some(c=>c.id===old.id && c.revision>=old.revision))) return;
  // The order lock also protects the transition for an already-synced refund from an older release.
  // Preserve the original bank payment and never generate a second refund notification during repair.
  if (order.paymentStatus === "paid" && ["card","installment"].includes(order.paymentMethod) &&
      order.total > 0 && refundedTetri(refunds) === order.total) {
    await tx.update(orders).set({paymentStatus:"refunded",updatedAt:new Date()}).where(eq(orders.id,id));
    await tx.insert(schema.orderEvents).values({orderId:id,type:"refund_completed",actor:"system",
      note:"ხიდმა დაადასტურა თანხის სრულად დაბრუნება · "+formatTetri(order.total)});
    order.paymentStatus="refunded";
  }
  const changedRequests=changes.filter(c=>!before?.changes?.some(old=>old.id===c.id && old.revision===c.revision));
  const changedRefunds=refunds.filter(r=>!before?.refunds?.some(old=>old.id===r.id && old.revision===r.revision));
  const unchanged=before?.summary===snapshot.summary && before.shipments.length===snapshot.shipments.length &&
    before.shipments.every(old=>snapshot.shipments.some(s=>s.id===old.id && s.revision===old.revision));
  if(unchanged && !newCancellations.length && !changedRequests.length && !changedRefunds.length) return;
  const changed=snapshot.shipments.filter(s=>{
    const old=before?.shipments.find(p=>p.id===s.id);
    return old ? (s.revision>old.revision && (s.status!==old.status || s.issue!==old.issue)) : true;
  });
  const final=["delivered","collected"].includes(snapshot.summary);
  const wasCancelled=order.status==="cancelled";
  const status=wasCancelled || snapshot.summary==="cancelled" ? "cancelled" : final?"completed":snapshot.summary==="ready"?"ready_for_pickup":snapshot.summary==="transit"?"shipped":order.status;
  await tx.update(orders).set({shipmentSnapshot:snapshot,status,updatedAt:new Date()}).where(eq(orders.id,id));
  if (status === "cancelled" || changed.some(s => s.issue || s.status === "cancelled") ||
      changedRequests.some(c => ["address","pickup"].includes(c.kind) && ["approved","applied"].includes(c.state))) {
    await invalidateDeliveryDate(tx, order);
  }
  for (const {kind, ...detail} of shipmentSmsEvents(order, snapshot)) {
    await enqueueOrderSms(tx, {...order, status, shipmentSnapshot:snapshot}, kind, detail);
  }
  if(status==="cancelled" && !wasCancelled) {
    const staff=await deliveryRecipients(tx,store.id,true);
    const targets:{account?:string;email:string}[]=staff.length?[...staff]:[{account:"responsible",email:""}];
    if(order.customerEmail && order.status!=="pending_payment")targets.push({email:order.customerEmail});
    for(const target of targets) {
      const subject=brand+" · "+order.number+" · შეკვეთა გაუქმდა";
      const link=siteUrl()+(target.account?"/admin/orders/"+order.number:"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken));
      await tx.insert(notifications).values({orderId:id,event:"order_cancelled",channel:"email",audience:target.account?"staff":"customer",
        recipient:target.email,subject,body:subject+"\n"+link,html:deliveryMailHtml(store,subject,subject,link),status:"queued",
        dedupeKey:[id,"delivery_cancelled",target.account??"customer"].join(":"),
        shipmentMeta:{shipment:id,revision:1,account:target.account,exception:true}}).onConflictDoNothing();
    }
  }
  for(const change of changedRequests){
    if(change.state==="approved" && change.kind==="address") {
      const events=schema.orderEvents;
      const [proposal]=await tx.select().from(events).where(and(eq(events.orderId,id),eq(events.type,"delivery_change_"+change.id)));
      const address=proposal?.deliveryAddressChange;
      if(!address || order.deliveryMethod!=="delivery")throw new Error("Missing approved address");
      await tx.update(orders).set(address).where(eq(orders.id,id));
      await tx.insert(events).values({orderId:id,type:"delivery_address_applied_"+change.id,actor:"system",deliveryAddressChange:address,
        note:[order.region,order.city,order.address].filter(Boolean).join(", ")+" → "+[address.region,address.city,address.address].join(", ")});
    }
    const recipients=await deliveryRecipients(tx,store.id,true);
    const targets:{account?:string;email:string}[]=recipients.length?[...recipients]:[{account:"responsible",email:""}];
    if(order.customerEmail) targets.push({email:order.customerEmail});
    for(const target of targets) {
      const subject=brand+" · "+order.number+" · "+changeStateText[change.state];
      const link=siteUrl()+(target.account?"/admin/orders/"+order.number:"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken));
      const body=[subject,changeKindText[change.kind],link].join("\n\n");
      await tx.insert(notifications).values({orderId:id,event:"order_change",channel:"email",audience:target.account?"staff":"customer",
        recipient:target.email,subject,body,html:deliveryMailHtml(store,subject,body,link),status:"queued",
        dedupeKey:[id,"change",change.id,change.revision,target.account??"customer"].join(":"),
        shipmentMeta:{shipment:change.id,revision:change.revision,account:target.account,exception:true}}).onConflictDoNothing();
    }
  }
  for(const refund of changedRefunds){
    if(!order.customerEmail) continue;
    const subject=brand+" · "+order.number+" · "+refundText[refund.state];
    const link=siteUrl()+"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken);
    const body=subject+" · "+formatTetri(refund.amount)+"\n"+link;
    await tx.insert(notifications).values({orderId:id,event:"refund",channel:"email",audience:"customer",recipient:order.customerEmail,subject,body,html:deliveryMailHtml(store,subject,body,link),
      dedupeKey:[id,"refund",refund.id,refund.revision].join(":"),status:"queued",shipmentMeta:{shipment:refund.id,revision:refund.revision,exception:false}}).onConflictDoNothing();
  }
  const items=await tx.select().from(orderItems).where(eq(orderItems.orderId,id));
  const names=new Map(items.map(i=>[i.productId,i.name]));
  for(const entry of newCancellations){
    const recipients=await deliveryRecipients(tx,store.id,true);
    const targets:{email:string;account?:string}[]=recipients.length?[...recipients]:[{account:"responsible",email:""}];
    if(order.customerEmail)targets.push({email:order.customerEmail});
    for(const target of targets) {
      const link=siteUrl()+(target.account?"/admin/orders/"+order.number:"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken));
      const subject=brand+" · "+order.number+" · ნივთი გაუქმდა";
      const body=[subject,(names.get(entry.product??"")??"ნივთი")+" × "+entry.quantity,"თანხა შემცირდა "+formatTetri(entry.amount)+"-ით",link].join("\n\n");
      await tx.insert(notifications).values({orderId:id,event:"item_cancelled",channel:"email",audience:target.account?"staff":"customer",
        recipient:target.email,subject,body,html:deliveryMailHtml(store,subject,body,link),status:"queued",
        dedupeKey:[id,"item_cancelled",entry.id,target.account??"customer"].join(":"),
        shipmentMeta:{shipment:entry.id,revision:1,account:target.account,exception:true}}).onConflictDoNothing();
    }
  }
  const detail=(s:Shipment)=>s.items.map(i=>(names.get(i.product??"")??"ნივთი")+" × "+i.quantity).join("\n");
  const completed=changed.filter(s=>["delivered","collected"].includes(s.status));
  const preparing = snapshot.summary === "preparing" && before?.summary !== "preparing" &&
    order.status !== "pending_payment" && !wasCancelled ? changed.find(s => s.status === "preparing") : undefined;
  for(const s of changed) {
    const exception=Boolean(s.issue) || ["returning","returned","cancelled"].includes(s.status);
    const recipients=await deliveryRecipients(tx,store.id,exception);
    const old=before?.shipments.find(p=>p.id===s.id);
    const customerEvent=s===preparing || (!["preparing","cancelled"].includes(s.status) && old?.status!==s.status)||s.issue!==null;
    const sendFinal=final && s.id===completed.at(-1)?.id;
    const audience:{email:string;account?:string}[]=[...recipients];
    if(!recipients.length && exception) audience.push({email:"",account:"responsible"});
    if(order.customerEmail && customerEvent && (!final || sendFinal)) audience.push({email:order.customerEmail});
    for(const destination of audience) {
      const summary=sendFinal ? stateText[snapshot.summary] : stateText[s.status];
      const heading=s.issue ? "მიწოდება შეფერხდა" : s.status==="cancelled" ? "გზავნილი გაუქმდა" : !sendFinal && ["delivered","collected","ready","transit"].includes(s.status) ? "გზავნილი · "+summary : summary;
      const subject=brand+" · "+order.number+" · "+heading;
      const link=siteUrl()+(destination.account?"/admin/orders/"+order.number:"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken));
      const body=[subject,s.issue?issueText[s.issue]:null,sendFinal?items.flatMap(i=>{
          const quantity=i.quantity-cancellations.filter(c=>c.product===i.productId).reduce((sum,c)=>sum+c.quantity,0);
          return quantity>0?[i.name+" × "+quantity]:[];
        }).join("\n"):detail(s),
        order.deliveryMethod==="pickup" && order.pickupPoint ? [order.pickupPoint.name,order.pickupPoint.address,order.pickupPoint.hours].join(" · "):null,
        "შეკვეთის მდგომარეობა: "+stateText[snapshot.summary],link].filter(Boolean).join("\n\n");
      await tx.insert(notifications).values({orderId:id,event:"shipment",channel:"email",audience:destination.account?"staff":"customer",
        recipient:destination.email,subject,body,html:deliveryMailHtml(store,subject,body,link),status:"queued",dedupeKey:[id,s.id,s.revision,destination.account??"customer"].join(":"),
        shipmentMeta:{shipment:s.id,revision:s.revision,account:destination.account,exception,status:s.status,issue:s.issue}}).onConflictDoNothing();
    }
  }
}

/** Khidi's receipt describes the whole order. Never enqueue or resend mail to reconcile this count. */
async function syncEmailReceipt(
  row: { id:string; order:string; request:string; store:string },
  claim: { checked:string; received:typeof attempts.$inferSelect["emailReceipt"] },
) {
  const db=await getDb();
  const [{observed,...counts}]=await db.select({
    observed:sql<string>`statement_timestamp()::text`,
    queued:sql<number>`count(*) filter (where ${notifications.status} in ('queued','sending'))::int`,
    sent:sql<number>`count(*) filter (where ${notifications.status}='sent')::int`,
    failed:sql<number>`count(*) filter (where ${notifications.status}='failed')::int`,
    skipped:sql<number>`count(*) filter (where ${notifications.status}='skipped')::int`
  }).from(notifications).where(and(eq(notifications.orderId,row.order),eq(notifications.channel,"email")));
  const prior=claim.received;
  if(prior && prior.queued===counts.queued && prior.sent===counts.sent &&
    prior.failed===counts.failed && prior.skipped===counts.skipped) return;

  // A retry may return to the previous totals after Khidi accepted a POST but its response was lost.
  // Forget the previous acknowledgement first. A slow worker cannot overwrite a newer poll's result.
  const ownsClaim=and(eq(attempts.id,row.id),eq(attempts.storeId,getStore().id),
    sql`${attempts.deliveryCheckedAt}=${claim.checked}::timestamptz`);
  const [active]=await db.update(attempts).set({emailReceipt:null}).where(ownsClaim).returning({id:attempts.id});
  if(!active) return;
  const ack=await deliveryResource(new URLSearchParams(),row.store,undefined,{action:"delivery_receipt",
    request:row.request,...counts,observed:new Date(observed).toISOString()});
  if(!ack || typeof ack!=="object" || !("received" in ack) || ack.received!==true)
    throw new Error("Email receipt not acknowledged");
  await db.update(attempts).set({emailReceipt:counts}).where(ownsClaim);
}

/** Fetch outside the transaction. Atomic projection + outbox and revision checks make concurrent retries safe. */
export async function syncDeliveries() {
  const db=await getDb(),storeId=getStore().id;
  const due=sql`(${attempts.deliveryCheckedAt} is null or ${attempts.deliveryCheckedAt} < now()-interval '45 seconds')`;
  const batch=await db.select({id:attempts.id,order:attempts.orderId,request:attempts.fulfillmentId,store:attempts.storeKey}).from(attempts)
    .innerJoin(orders,eq(orders.id,attempts.orderId)).where(and(eq(attempts.storeId,storeId),eq(orders.storeId,storeId),
      eq(attempts.state,"accepted"),isNotNull(attempts.fulfillmentId),due))
    .orderBy(sql`${attempts.deliveryCheckedAt} asc nulls first`,asc(attempts.id)).limit(30);
  // Bound simultaneous pressure on the Hub and touch failures too so one unavailable order cannot starve the queue.
  for(let start=0;start<batch.length;start+=5) await Promise.all(batch.slice(start,start+5).map(async row=>{
    if(!row.order || !row.request) return;
    const [claim]=await db.update(attempts).set({deliveryCheckedAt:sql`statement_timestamp()`})
      .where(and(eq(attempts.id,row.id),eq(attempts.storeId,storeId),eq(attempts.state,"accepted"),
        eq(attempts.orderId,row.order),eq(attempts.fulfillmentId,row.request),due))
      .returning({checked:sql<string>`${attempts.deliveryCheckedAt}::text`,received:attempts.emailReceipt});
    if(!claim) return;
    try {
      const snapshot=deliverySnapshot.parse(await deliveryResource(new URLSearchParams({shipments:row.request!}),row.store));
      await db.transaction(tx=>project(tx,row.order!,snapshot));
      for(const change of snapshot.changes??[]) {
        if(change.kind!=="address" || change.state!=="approved")continue;
        const [applied]=await db.select({id:schema.orderEvents.id}).from(schema.orderEvents).where(and(eq(schema.orderEvents.orderId,row.order!),
          eq(schema.orderEvents.type,"delivery_address_applied_"+change.id)));
        if(applied)await deliveryResource(new URLSearchParams(),row.store,undefined,{action:"address_applied",request:row.request,id:change.id,revision:change.revision});
      }
    } catch { console.warn("Shipment refresh deferred",row.id); }
    // Acceptance, payment and status emails can precede the first shipment, or outlive its cancellation.
    try { await syncEmailReceipt({...row,order:row.order,request:row.request},claim); }
    catch { console.warn("Order email receipt deferred",row.id); }
  }));
}

export async function deliveryDestination(n:typeof notifications.$inferSelect) {
  const meta=n.shipmentMeta;
  if(!meta || !n.orderId) return n.recipient;
  const db=await getDb(),storeId=getStore().id;
  const [order]=await db.select().from(orders).where(and(eq(orders.id,n.orderId),eq(orders.storeId,storeId)));
  if(n.event==="refund")return order?.shipmentSnapshot?.refunds?.some(r=>r.id===meta.shipment&&r.revision===meta.revision)?order.customerEmail:null;
  if(n.event==="order_cancelled"){
    if(order?.status!=="cancelled")return null;
    return meta.account?staffDestination(meta.account,true):order.customerEmail;
  }
  if(n.event==="item_cancelled"){
    if(!order?.shipmentSnapshot?.cancellations?.some(c=>c.id===meta.shipment))return null;
    return meta.account?staffDestination(meta.account,true):order.customerEmail;
  }
  if(n.event==="order_change"){
    if(!order?.shipmentSnapshot?.changes?.some(c=>c.id===meta.shipment && c.revision===meta.revision))return null;
    if(!meta.account)return order.customerEmail;
    return staffDestination(meta.account,true);
  }
  const current=order?.shipmentSnapshot?.shipments.find(s=>s.id===meta.shipment);
  if(!order || !current) return null;
  const superseded = meta.status === undefined ? current.revision !== meta.revision :
    current.status !== meta.status || current.issue !== meta.issue;
  if(superseded || (order.status==="cancelled" && !meta.account)) return null;
  if(!meta.account) return order.customerEmail;
  return staffDestination(meta.account,meta.exception);
}

async function staffDestination(account:string,exception:boolean){
  const db=await getDb();
  const recipients=await db.transaction(tx=>deliveryRecipients(tx,getStore().id,exception));
  if(account==="responsible"){
    if(!recipients.length) throw new Error("Delivery administrator required");
    return recipients[0].email;
  }
  return recipients.find(m=>m.account===account)?.email??null;
}
