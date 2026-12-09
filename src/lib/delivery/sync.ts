import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb, schema } from "@/db";
import type { Tx } from "@/lib/catalog/lock";
import { siteUrl } from "@/lib/site";
import { deliveryResource } from "./remote";
import { deliverySnapshot, issueText, refundText, stateText, type ShipmentSnapshot } from "./shipment";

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
  const store=getStore();
  const [order]=await tx.select().from(orders).where(and(eq(orders.id,id),eq(orders.storeId,store.id))).for("update");
  if(!order) return;
  const before=order.shipmentSnapshot;
  if(before?.shipments.some(old=>!snapshot.shipments.some(s=>s.id===old.id && s.revision>=old.revision))) return;
  const refunds=snapshot.refunds??[];
  if(before?.refunds?.some(old=>!refunds.some(r=>r.id===old.id && r.revision>=old.revision))) return;
  const changedRefunds=refunds.filter(r=>!before?.refunds?.some(old=>old.id===r.id && old.revision===r.revision));
  if(!changedRefunds.length && (!snapshot.shipments.length || (before?.summary===snapshot.summary && before.shipments.length===snapshot.shipments.length && before.shipments.every(old=>snapshot.shipments.some(s=>s.id===old.id && s.revision===old.revision))))) return;
  const changed=snapshot.shipments.filter(s=>{
    const old=before?.shipments.find(p=>p.id===s.id);
    return old ? (s.revision>old.revision && (s.status!==old.status || s.issue!==old.issue)) : true;
  });
  const final=["delivered","collected"].includes(snapshot.summary);
  const status=order.status==="cancelled" || snapshot.summary==="cancelled" ? "cancelled" : final?"completed":snapshot.summary==="ready"?"ready_for_pickup":snapshot.summary==="transit"?"shipped":order.status;
  await tx.update(orders).set({shipmentSnapshot:snapshot,status,updatedAt:new Date()}).where(eq(orders.id,id));
  for(const refund of changedRefunds){
    if(!order.customerEmail) continue;
    const subject=store.name+" · "+order.number+" · "+refundText[refund.state];
    const body=subject+" · "+refund.amount/100+" ₾\n"+siteUrl()+"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken);
    await tx.insert(notifications).values({orderId:id,event:"refund",channel:"email",audience:"customer",recipient:order.customerEmail,subject,body,
      dedupeKey:[id,"refund",refund.id,refund.revision].join(":"),status:"queued",shipmentMeta:{shipment:refund.id,revision:refund.revision,exception:false}}).onConflictDoNothing();
  }
  const items=await tx.select().from(orderItems).where(eq(orderItems.orderId,id));
  const names=new Map(items.map(i=>[i.productId,i.name]));
  const detail=(s:Shipment)=>s.items.map(i=>(names.get(i.product??"")??"ნივთი")+" × "+i.quantity).join("\n");
  const completed=changed.filter(s=>["delivered","collected"].includes(s.status));
  for(const s of changed) {
    const exception=Boolean(s.issue) || ["returning","returned","cancelled"].includes(s.status);
    const recipients=await deliveryRecipients(tx,store.id,exception);
    const old=before?.shipments.find(p=>p.id===s.id);
    const customerEvent=(!["preparing","cancelled"].includes(s.status) && old?.status!==s.status)||s.issue!==null;
    const sendFinal=final && s.id===completed.at(-1)?.id;
    const audience:{email:string;account?:string}[]=[...recipients];
    if(!recipients.length && exception) audience.push({email:"",account:"responsible"});
    if(order.customerEmail && customerEvent && (!final || sendFinal)) audience.push({email:order.customerEmail});
    for(const destination of audience) {
      const summary=sendFinal ? stateText[snapshot.summary] : stateText[s.status];
      const heading=s.issue ? "მიწოდება შეფერხდა" : s.status==="cancelled" ? "გზავნილი გაუქმდა" : !sendFinal && ["delivered","collected","ready","transit"].includes(s.status) ? "გზავნილი · "+summary : summary;
      const subject=store.name+" · "+order.number+" · "+heading;
      const link=siteUrl()+(destination.account?"/admin/orders/"+order.number:"/order/"+order.number+"?t="+encodeURIComponent(order.accessToken));
      const body=[subject,s.issue?issueText[s.issue]:null,sendFinal?items.map(i=>i.name+" × "+i.quantity).join("\n"):detail(s),
        order.deliveryMethod==="pickup" && order.pickupPoint ? [order.pickupPoint.name,order.pickupPoint.address,order.pickupPoint.hours].join(" · "):null,
        "შეკვეთის მდგომარეობა: "+stateText[snapshot.summary],link].filter(Boolean).join("\n\n");
      await tx.insert(notifications).values({orderId:id,event:"shipment",channel:"email",audience:destination.account?"staff":"customer",
        recipient:destination.email,subject,body,status:"queued",dedupeKey:[id,s.id,s.revision,destination.account??"customer"].join(":"),
        shipmentMeta:{shipment:s.id,revision:s.revision,account:destination.account,exception,status:s.status,issue:s.issue}}).onConflictDoNothing();
    }
  }
}

/** Fetch outside the transaction. Atomic projection + outbox and revision checks make concurrent retries safe. */
export async function syncDeliveries() {
  const db=await getDb(),storeId=getStore().id;
  const batch=await db.select({id:attempts.id,order:attempts.orderId,request:attempts.fulfillmentId,store:attempts.storeKey}).from(attempts)
    .innerJoin(orders,eq(orders.id,attempts.orderId)).where(and(eq(attempts.storeId,storeId),eq(orders.storeId,storeId),
      eq(attempts.state,"accepted"),isNotNull(attempts.fulfillmentId),
      sql`(${attempts.deliveryCheckedAt} is null or ${attempts.deliveryCheckedAt} < now()-interval '45 seconds')`))
    .orderBy(sql`${attempts.deliveryCheckedAt} asc nulls first`,asc(attempts.id)).limit(30);
  // Bound simultaneous pressure on the Hub and touch failures too so one unavailable order cannot starve the queue.
  for(let start=0;start<batch.length;start+=5) await Promise.all(batch.slice(start,start+5).map(async row=>{
    try {
      const snapshot=deliverySnapshot.parse(await deliveryResource(new URLSearchParams({shipments:row.request!}),row.store));
      await db.transaction(tx=>project(tx,row.order!,snapshot));
      if (snapshot.shipments.length || snapshot.refunds?.length) {
        const [receipt]=await db.select({
          observed:sql<string>`statement_timestamp()`,
          queued:sql<number>`count(*) filter (where ${notifications.status} in ('queued','sending'))::int`,
          sent:sql<number>`count(*) filter (where ${notifications.status}='sent')::int`,
          failed:sql<number>`count(*) filter (where ${notifications.status}='failed')::int`,
          skipped:sql<number>`count(*) filter (where ${notifications.status}='skipped')::int`
        }).from(notifications).where(and(eq(notifications.orderId,row.order!),isNotNull(notifications.shipmentMeta)));
        await deliveryResource(new URLSearchParams(),row.store,undefined,{action:"delivery_receipt",request:row.request,
          ...receipt,observed:new Date(receipt.observed).toISOString()});
      }
    } catch { console.warn("Shipment refresh deferred",row.id); }
    finally { await db.update(attempts).set({deliveryCheckedAt:new Date()}).where(eq(attempts.id,row.id)); }
  }));
}

export async function deliveryDestination(n:typeof notifications.$inferSelect) {
  const meta=n.shipmentMeta;
  if(!meta || !n.orderId) return n.recipient;
  const db=await getDb(),storeId=getStore().id;
  const [order]=await db.select().from(orders).where(and(eq(orders.id,n.orderId),eq(orders.storeId,storeId)));
  if(n.event==="refund")return order?.shipmentSnapshot?.refunds?.some(r=>r.id===meta.shipment&&r.revision===meta.revision)?order.customerEmail:null;
  const current=order?.shipmentSnapshot?.shipments.find(s=>s.id===meta.shipment);
  if(!order || !current) return null;
  const superseded = meta.status === undefined ? current.revision !== meta.revision :
    current.status !== meta.status || current.issue !== meta.issue;
  if(superseded || (order.status==="cancelled" && !meta.account)) return null;
  if(!meta.account) return order.customerEmail;
  const recipients=await db.transaction(tx=>deliveryRecipients(tx,storeId,meta.exception));
  if(meta.account==="responsible"){
    if(!recipients.length) throw new Error("Delivery administrator required");
    return recipients[0].email;
  }
  return recipients.find(m=>m.account===meta.account)?.email??null;
}
