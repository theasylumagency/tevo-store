import assert from "node:assert/strict";
import test from "node:test";
import { customerOrderPresentation, pickupNotice } from "../src/lib/orders/presentation";

test("cancelled and completed orders never use the newly received acknowledgement", () => {
  for (const status of ["cancelled", "completed", "confirmed", "shipped", "ready_for_pickup"]) {
    for (const paymentStatus of ["unpaid", "paid", "failed", "refunded"]) {
      const presentation = customerOrderPresentation({ status, paymentStatus, paymentMethod: "card" });
      assert.equal(presentation.received, false, `${status}/${paymentStatus}`);
      assert.equal(presentation.canRetryPayment, false, `${status}/${paymentStatus}`);
      assert.doesNotMatch(presentation.title, /შეკვეთა მიღებულია/);
    }
  }
  assert.equal(customerOrderPresentation({ status: "new", paymentStatus: "unpaid", paymentMethod: "cash" }).received, true);
});

test("payment retry is exposed only for a failed online payment on a pending order", () => {
  for (const paymentMethod of ["card", "installment"]) {
    assert.equal(customerOrderPresentation({ status: "pending_payment", paymentStatus: "failed", paymentMethod }).canRetryPayment, true);
    for (const paymentStatus of ["unpaid", "pending", "paid", "refunded"]) {
      assert.equal(customerOrderPresentation({ status: "pending_payment", paymentStatus, paymentMethod }).canRetryPayment, false);
    }
  }
  assert.equal(customerOrderPresentation({ status: "pending_payment", paymentStatus: "failed", paymentMethod: "cash" }).canRetryPayment, false);
});

test("order links distinguish installments, courier updates and when to collect", () => {
  const loan = { status: "new", paymentStatus: "paid", paymentMethod: "installment", deliveryMethod: "pickup" };
  const received = customerOrderPresentation(loan);
  assert.match(received.detail, /განვადება.*დაელოდეთ.*მზადაა გასატანად/);
  assert.doesNotMatch(received.detail, /გადახდა მიღებულია|მიტანის თარიღს/);
  const ready = customerOrderPresentation({ ...loan, status: "ready_for_pickup" });
  assert.match(ready.detail, /მოსვლამდე დაგვიკავშირდით/);
  assert.doesNotMatch(ready.detail, /დაელოდეთ/);
  const partial = customerOrderPresentation({ ...loan, shipmentSnapshot: { summary:"part_ready", shipments:[] } });
  assert.doesNotMatch(partial.detail, /დაელოდეთ/);
  assert.match(partial.title, /ნაწილი მზადაა/);
  const pickup = { ...loan, status:"ready_for_pickup", shipmentSnapshot: {
    summary:"ready", shipments:[{ id:"parcel", revision:1, updated:"", issue:"other", status:"ready", items:[] }],
  } } satisfies Parameters<typeof customerOrderPresentation>[0];
  const blocked = customerOrderPresentation(pickup);
  assert.equal(blocked.tone, "warning");
  assert.doesNotMatch(blocked.title, /მზადაა/);
  assert.match(blocked.detail, /დაგვიკავშირდით/);
  assert.equal(pickupNotice(pickup), "pickup_blocked");
  assert.equal(pickupNotice({ ...pickup, status:"cancelled" }), null);
  assert.equal(pickupNotice({ ...pickup, deliveryMethod:"delivery" }), null);
  assert.equal(pickupNotice({ ...pickup, shipmentSnapshot:{ summary:"part_ready", shipments:[] } }), "part_ready");
  const courier = customerOrderPresentation({ ...loan, paymentMethod:"card", deliveryMethod:"delivery" });
  assert.match(courier.detail, /გადახდა მიღებულია.*მიტანის თარიღს/);
  assert.doesNotMatch(courier.detail, /მზადაა გასატანად/);
});

test("cancellation does not claim a refund before the payment status confirms it", () => {
  const paid = customerOrderPresentation({ status: "cancelled", paymentStatus: "paid", paymentMethod: "card" });
  const refunded = customerOrderPresentation({ status: "cancelled", paymentStatus: "refunded", paymentMethod: "card" });
  assert.doesNotMatch(paid.detail, /დაბრუნება შესრულებულია/);
  assert.match(refunded.detail, /დაბრუნება შესრულებულია/);
  assert.equal(paid.tone, "neutral");
});

test("legacy pending order with unknown delivery cannot retry online payment", () => {
  const state = customerOrderPresentation({ status: "pending_payment", paymentStatus: "failed", paymentMethod: "card", deliveryMethod: "delivery", deliveryFee: null });
  assert.equal(state.canRetryPayment, false);
  assert.equal(state.received, false);
  assert.match(state.title, /დასაზუსტებელია/);
});
