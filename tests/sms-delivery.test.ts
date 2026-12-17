import assert from "node:assert/strict";
import test from "node:test";
import { isShipmentSmsCurrent, shipmentSmsEvents } from "../src/lib/delivery/shipment-sms";
import type { ShipmentSnapshot } from "../src/lib/delivery/shipment";

type Shipment = ShipmentSnapshot["shipments"][number];
const parcel = (status: Shipment["status"], id = "first", revision = 1, issue: Shipment["issue"] = null): Shipment =>
  ({ status, id, revision, issue, updated: "2026-12-16T05:00:00Z", items: [] });
const snapshot = (summary: ShipmentSnapshot["summary"], ...shipments: Shipment[]): ShipmentSnapshot => ({ summary, shipments });
const order = (shipmentSnapshot: ShipmentSnapshot | null = null) => ({
  id: "order", customerPhone: "test-phone", status: "new", paymentMethod: "card", paymentStatus: "paid", shipmentSnapshot
});
const notice = (event: ReturnType<typeof shipmentSmsEvents>[number]) => ({
  orderId: "order", recipient: "test-phone", event: "sms_" + event.kind, shipmentMeta: event.meta
});

test("no SMS during preparation, after delivery, or on a status-neutral revision", () => {
  const preparing = snapshot("preparing", parcel("preparing"));
  assert.deepEqual(shipmentSmsEvents(order(), preparing), []);
  const transit = snapshot("transit", parcel("transit", "first", 2));
  const [sent] = shipmentSmsEvents(order(preparing), transit);
  assert.equal(sent.kind, "transit");
  assert.equal(sent.dedupe, "full");
  const reassigned = snapshot("transit", parcel("transit", "first", 3));
  assert.deepEqual(shipmentSmsEvents(order(transit), reassigned), []);
  assert.equal(isShipmentSmsCurrent(notice(sent), order(reassigned)), true);
  const delivered = snapshot("delivered", parcel("delivered", "first", 4));
  assert.deepEqual(shipmentSmsEvents(order(transit), delivered), []);
  assert.equal(isShipmentSmsCurrent(notice(sent), order(delivered)), false);
  assert.equal(isShipmentSmsCurrent(notice(sent), { ...order(transit), customerPhone: "another-phone" }), false);
});

test("split shipments are labelled accurately, coalesced, and superseded by a full update", () => {
  for (const kind of ["ready", "transit"] as const) {
    const partial = snapshot(kind === "ready" ? "part_ready" : "part_transit", parcel(kind), parcel(kind, "second"));
    const events = shipmentSmsEvents(order(), partial);
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, kind);
    assert.equal(events[0].values.part, "შეკვეთის ნაწილი");
    assert.equal(isShipmentSmsCurrent(notice(events[0]), order(partial)), true);
    const all = snapshot(kind, ...partial.shipments, parcel(kind, "third"));
    const [full] = shipmentSmsEvents(order(partial), all);
    assert.equal(full.values.part, "შეკვეთა");
    assert.equal(isShipmentSmsCurrent(notice(events[0]), order(all)), false);
    assert.equal(isShipmentSmsCurrent(notice(full), order(all)), true);
  }
});

test("one warning per active issue, no stale transit or resolved issue SMS", () => {
  const transit = snapshot("transit", parcel("transit"));
  const delayed = snapshot("transit", parcel("transit", "first", 2, "weather"), parcel("transit", "second", 1, "weather"));
  const [sent] = shipmentSmsEvents(order(), transit);
  const events = shipmentSmsEvents(order(transit), delayed);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "issue");
  assert.match(events[0].values.issue, /ამინდ/);
  assert.equal(isShipmentSmsCurrent(notice(sent), order(delayed)), false);
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(delayed)), true);
  assert.deepEqual(shipmentSmsEvents(order(delayed), delayed), []);
  const resolved = snapshot("transit", parcel("transit", "first", 3), parcel("transit", "second", 2));
  assert.deepEqual(shipmentSmsEvents(order(delayed), resolved), []);
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(resolved)), false);
});

test("a pickup initially blocked by an issue can announce readiness when the warehouse clears it", () => {
  const held = snapshot("ready", parcel("ready", "first", 1, "other"));
  const clear = snapshot("ready", parcel("ready", "first", 2));
  assert.deepEqual(shipmentSmsEvents(order(), held).map(e=>e.kind), ["issue"]);
  const events = shipmentSmsEvents(order(held), clear);
  assert.deepEqual(events.map(e=>[e.kind,e.dedupe]), [["ready","full"]]);
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(held)), false);
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(clear)), true);
  assert.deepEqual(shipmentSmsEvents(order(clear), clear), []);
});

test("only actual cancellations qualify, with a single message when several items were cancelled", () => {
  const cancelled = snapshot("cancelled");
  const partial = { ...snapshot("received", parcel("cancelled")), cancellations: [
    { id: "c1", product: "thing", quantity: 1, amount: 3000 },
    { id: "c2", product: "other", quantity: 1, amount: 2500 }
  ] };
  assert.deepEqual(shipmentSmsEvents(order(), snapshot("received", parcel("cancelled"))), []);
  assert.deepEqual(shipmentSmsEvents({ ...order(), paymentStatus: "failed" }, cancelled), []);
  assert.deepEqual(shipmentSmsEvents({ ...order(), status: "pending_payment" }, cancelled), []);
  assert.equal(shipmentSmsEvents({ ...order(), paymentStatus: "unpaid", paymentMethod: "cash" }, cancelled).length, 1);
  const events = shipmentSmsEvents(order(), partial);
  assert.equal(events.length, 1);
  assert.equal(events[0].values.part, "შეკვეთის ნაწილი");
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(partial)), true);
  const full = { ...cancelled, cancellations: partial.cancellations };
  const [event] = shipmentSmsEvents(order(), full);
  assert.equal(event.kind, "cancelled");
  assert.equal(event.dedupe, "full");
  assert.equal(isShipmentSmsCurrent(notice(events[0]), order(full)), false);
  assert.equal(isShipmentSmsCurrent(notice(event), order(full)), true);
});

test("a cancelled order can still receive a confirmed refund, exactly once for each refund", () => {
  const pending = { ...snapshot("cancelled"), refunds: [{ id: "refund", revision: 1, state: "processing" as const, amount: 1599 }] };
  const prior = { ...order(), status: "cancelled" };
  assert.deepEqual(shipmentSmsEvents(prior, pending), []);
  const completed = { ...snapshot("cancelled"), refunds: [{ ...pending.refunds[0], revision: 2, state: "completed" as const }] };
  const [event] = shipmentSmsEvents({ ...prior, shipmentSnapshot: pending }, completed);
  assert.equal(event.kind, "refund");
  assert.equal(event.values.amount, "15,99 ₾");
  assert.equal(isShipmentSmsCurrent(notice(event), { ...prior, shipmentSnapshot: completed }), true);
  assert.equal(isShipmentSmsCurrent(notice(event), { ...prior, shipmentSnapshot: pending }), false);
  assert.deepEqual(shipmentSmsEvents({ ...prior, shipmentSnapshot: completed }, completed), []);
});
