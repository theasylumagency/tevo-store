import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { enqueueOrderSms } from "../../src/lib/messaging/order-sms";
import { dispatch } from "../../src/lib/messaging/outbox";
import { saveSmsPreferences } from "../../src/lib/messaging/preferences";
import { shipmentSmsEvents } from "../../src/lib/delivery/shipment-sms";
import type { ShipmentSnapshot } from "../../src/lib/delivery/shipment";

test("a hold and its clearance lead to one current pickup invitation, including delayed dispatch", async () => {
  Object.assign(process.env, { STORE_ID:"rodo", DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    EMAIL_TRANSPORT:"off", SMS_PROVIDER:"console", PUBLIC_BASE_URL:"https://rodo.example" });
  const db=await getDb();
  const {orders,notifications}=schema;
  await saveSmsPreferences({enabled:true},"");
  for(const scenario of ["sent","skipped","queued","silent"]) {
    const [initial]=await db.insert(orders).values({storeId:"rodo",number:"R-"+scenario,shortCode:randomUUID().slice(0,8),
      accessToken:randomUUID(),customerName:"Local",customerPhone:"+995599000000",status:"confirmed",paymentMethod:"cash",
      paymentStatus:"unpaid",deliveryMethod:"pickup",subtotal:15000,total:15000,deliveryFee:0}).returning();
    const parcel=randomUUID();
    let order=initial;
    const refresh=async(revision:number,hold:boolean)=>{
      const snapshot:ShipmentSnapshot={summary:"ready",shipments:[{id:parcel,revision,status:"ready",
        updated:new Date().toISOString(),issue:hold?"other":null,items:[]}]};
      const events=shipmentSmsEvents(order,snapshot);
      [order]=await db.update(orders).set({status:"ready_for_pickup",shipmentSnapshot:snapshot})
        .where(eq(orders.id,initial.id)).returning();
      for(const {kind,...detail} of events)await enqueueOrderSms(db,order,kind,detail);
    };
    await refresh(1,false);
    if(scenario==="sent" || scenario==="silent")await dispatch();
    await refresh(2,true);
    if(scenario==="sent" || scenario==="skipped")await dispatch();
    await refresh(3,false);
    await refresh(4,false);
    await dispatch();
    const rows=await db.select().from(notifications).where(eq(notifications.orderId,order.id)).orderBy(notifications.id);
    const delivered=rows.filter(n=>n.status==="sent").map(n=>n.event);
    assert.deepEqual(delivered,scenario==="sent" ? ["sms_ready","sms_issue","sms_ready"] :
      scenario==="skipped" ? ["sms_issue","sms_ready"] : ["sms_ready"],scenario);
  }
});
