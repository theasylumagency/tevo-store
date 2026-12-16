import assert from "node:assert/strict";
import test from "node:test";
import type { Order, OrderItem } from "../src/db/schema";
import { addDays, localDay, deliveryEligible, reminderEligible, reminderHours, validScheduleDay } from "../src/lib/messaging/schedule-rules";

test("delivery and reminder dates respect the Tbilisi calendar, including leap days", () => {
  assert.equal(localDay(new Date("2026-12-31T20:00:00Z")), "2027-01-01");
  assert.equal(addDays("2028-02-28",1),"2028-02-29");
  assert.equal(validScheduleDay("2028-02-29","date","2028-02-29"),true);
  assert.equal(validScheduleDay("2028-02-29","service","2028-02-29"),false);
  assert.equal(validScheduleDay("2027-02-29","date","2027-02-27"),false);
  assert.equal(validScheduleDay("2026-04-31","warranty","2026-04-26"),false);
  assert.equal(validScheduleDay("2026-12-10","date","2026-12-11"),false);
  assert.equal(reminderHours(new Date("2027-01-01T05:59:00Z")),false);
  assert.equal(reminderHours(new Date("2027-01-01T06:00:00Z")),true);
  assert.equal(reminderHours(new Date("2027-01-01T14:00:00Z")),false);
});

test("delivery promises and reminders respect fulfillment and refunds", () => {
  const o = {id:"o",shortCode:"ab9999cd",customerPhone:"+995599000000",status:"new",paymentMethod:"card",paymentStatus:"paid",deliveryMethod:"delivery"} as Order;
  const item = {orderId:o.id,productId:"p"} as OrderItem;
  assert.equal(deliveryEligible(o),true);
  assert.equal(deliveryEligible({...o,status:"completed"}),false);
  assert.equal(deliveryEligible({...o,deliveryMethod:"pickup"}),false);
  assert.equal(deliveryEligible({...o,shipmentSnapshot:{summary:"received",shipments:[],
    changes:[{id:"x",kind:"pickup",state:"applied",revision:1}]} }),false);
  assert.equal(reminderEligible(o,item),true);
  assert.equal(reminderEligible({...o,customerPhone:"+995322000000"},item),false);
  assert.equal(reminderEligible({...o,status:"cancelled"},item),false);
  assert.equal(reminderEligible({...o,paymentStatus:"refunded"},item),false);
  assert.equal(reminderEligible({...o,shipmentSnapshot:{summary:"delivered",shipments:[],
    cancellations:[{id:"x",product:"p",quantity:1,amount:1200}]}},item),false);
  assert.equal(reminderEligible({...o,shipmentSnapshot:{summary:"delivered",shipments:[],
    refunds:[{id:"x",revision:1,amount:1200,state:"completed"}]}},item),false);
});
