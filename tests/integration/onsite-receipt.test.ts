import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema, type StoreDatabase } from "@/db";
import type { Identity } from "@/lib/auth/staff";
import type { ShipmentSnapshot } from "@/lib/delivery/shipment";
import { confirmOnsitePayment } from "@/lib/orders/onsite";
import { tariffFixture } from "../fixtures/delivery-tariff";

function snapshot(summary: "delivered" | "collected" | "transit", quantity = 2): ShipmentSnapshot {
  return { summary, shipments: [{ id: randomUUID(), revision: 2, status: summary, issue: null,
    updated: "2026-12-09T11:00:00.000Z", items: [{ product: "fixture", quantity }] }] };
}

async function fixture(db: StoreDatabase, number: string, pickup = false) {
  const fee = pickup ? 0 : 1500;
  const [order] = await db.insert(schema.orders).values({
    storeId: "rodo", number, accessToken: randomUUID(), status: "completed",
    paymentMethod: "cash", paymentStatus: "unpaid", customerName: "Test", customerPhone: "+995599000000",
    customerEmail: "customer@example.test", deliveryMethod: pickup ? "pickup" : "delivery",
    deliveryTariff: tariffFixture(), deliveryFee: fee, subtotal: 15000, total: 15000 + fee,
    khidiSyncedAt: new Date(), shipmentSnapshot: snapshot(pickup ? "collected" : "delivered"),
  }).returning();
  await db.insert(schema.orderItems).values({ orderId: order.id, productId: "fixture", slug: "fixture",
    name: "Fixture", quantity: 2, unitPrice: 7500, lineTotal: 15000 });
  const input = { number, orderId: order.id, amount: pickup ? "150.00" : "165,00", instrument: "cash",
    reference: "", confirmed: true };
  const replace = (changes: Partial<typeof schema.orders.$inferInsert>) =>
    db.update(schema.orders).set(changes).where(eq(schema.orders.id, order.id));
  return { order, input, replace };
}

test("on-site receipts require an active store administrator, a final handover and the exact outstanding total", async t => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    EMAIL_TRANSPORT: "off", SMS_PROVIDER: "off" });
  const db = await getDb();
  const staff = async (role: Identity["role"], status: "active" | "disabled"): Promise<Identity> => {
    const [user] = await db.insert(schema.staffAccounts).values({ storeId: "rodo", role, status,
      email: role + "-" + status + "@example.test", name: "Operator" }).returning();
    return { id: user.id, version: user.version, role, label: user.name };
  };
  const admin = await staff("admin", "active");
  const editor = await staff("editor", "active");
  const disabled = await staff("admin", "disabled");
  const { order, input, replace } = await fixture(db, "R-820001");
  const { orders, payments, orderEvents, notifications } = schema;
  const reload = async () => (await db.select().from(orders).where(eq(orders.id, order.id)))[0];

  await t.test("rejects anonymous, stale, disabled, wrong-role or wrong-store confirmation", async () => {
    const actors: Identity[] = [
      { role: "admin", label: "admin" }, editor, { ...editor, role: "admin" }, disabled,
      { ...admin, version: admin.version! + 1 },
    ];
    for (const actor of actors) assert.equal(await confirmOnsitePayment(actor, input), "rejected");
    await replace({ storeId: "agrotrade" });
    assert.equal(await confirmOnsitePayment(admin, input), "rejected");
    await replace({ storeId: order.storeId });
    assert.equal(await confirmOnsitePayment(admin, { ...input, orderId: randomUUID() }), "rejected");
    assert.equal(await confirmOnsitePayment(admin, { ...input, number: "R-820009" }), "rejected");
  });

  await t.test("rejects incomplete, inconsistent or ambiguous evidence without recording a receipt", async () => {
    for (const changes of [
      { confirmed: false }, { instrument: "online" }, { instrument: "terminal", reference: " " },
      { amount: "150.00" }, { amount: "165.01" }, { amount: "164.99" }, { amount: "165.001" },
      { amount: "1.65e2" }, { amount: "16500" },
    ]) assert.equal(await confirmOnsitePayment(admin, { ...input, ...changes }), "rejected");
    const refund = { id: randomUUID(), revision: 1, state: "processing" as const, amount: 1500 };
    for (const changes of [
      { status: "shipped" }, { status: "cancelled" }, { paymentMethod: "card" },
      { paymentMethod: "installment" }, { paymentStatus: "refunded" }, { deliveryFee: null },
      { shipmentSnapshot: null }, { shipmentSnapshot: snapshot("transit") },
      { shipmentSnapshot: snapshot("collected") },
      { shipmentSnapshot: { ...snapshot("delivered"), shipments: [] } },
      { shipmentSnapshot: { ...snapshot("delivered"),
        shipments: snapshot("delivered").shipments.map(s => ({ ...s, status: "cancelled" as const })) } },
      { shipmentSnapshot: { ...snapshot("delivered"), refunds: [refund] } },
    ]) {
      await replace(changes);
      assert.equal(await confirmOnsitePayment(admin, input), "rejected");
      await replace({ status: order.status, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
        deliveryFee: order.deliveryFee, shipmentSnapshot: order.shipmentSnapshot });
    }
    assert.equal((await reload()).paymentStatus, "unpaid");
    assert.equal((await db.select().from(payments)).length, 0);
    assert.equal((await db.select().from(orderEvents)).length, 0);
  });

  await t.test("concurrent cash confirmations result in one payment, one audit event and no repeated notification", async () => {
    const results = await Promise.all([confirmOnsitePayment(admin, input), confirmOnsitePayment(admin, input)]);
    assert.deepEqual(results.sort(), ["duplicate", "recorded"]);
    assert.equal(await confirmOnsitePayment(admin, input), "duplicate");
    assert.equal(await confirmOnsitePayment(admin, { ...input, amount: "164.99" }), "rejected");
    assert.equal(await confirmOnsitePayment(admin, { ...input, instrument: "terminal", reference: "POS-0041" }), "rejected");
    const current = await reload();
    assert.equal(current.status, "completed");
    assert.equal(current.paymentStatus, "paid");
    const paid = await db.select().from(payments).where(eq(payments.orderId, order.id));
    assert.equal(paid.length, 1);
    assert.deepEqual([paid[0].provider, paid[0].status, paid[0].amount, paid[0].currency],
      ["onsite", "succeeded", 16500, "GEL"]);
    assert.ok(!paid[0].hubPending);
    assert.equal((paid[0].raw as { instrument: string }).instrument, "cash");
    assert.equal((paid[0].raw as { staffId: string }).staffId, admin.id);
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    assert.deepEqual(events.map(e => e.type), ["onsite_payment"]);
    assert.equal((await db.select().from(notifications)).length, 0);
  });

  await t.test("terminal pickup deducts each cancelled line once and requires a reference", async () => {
    const pickup = await fixture(db, "R-820002", true);
    const cancellation = { id: randomUUID(), product: "fixture", quantity: 1, amount: 7500 };
    const delivered = { ...snapshot("collected", 1), cancellations: [cancellation] };
    const terminal = { ...pickup.input, amount: "75.00", instrument: "terminal", reference: "POS-0042" };
    const duplicate = { ...cancellation, amount: 2500 };
    await pickup.replace({ shipmentSnapshot: { ...delivered, cancellations: [duplicate, duplicate] } });
    assert.equal(await confirmOnsitePayment(admin, { ...terminal, amount: "100.00" }), "rejected");
    await pickup.replace({ shipmentSnapshot: delivered });
    assert.equal(await confirmOnsitePayment(admin, pickup.input), "rejected");
    assert.equal(await confirmOnsitePayment(admin, { ...terminal, reference: "" }), "rejected");
    assert.equal(await confirmOnsitePayment(admin, terminal), "recorded");
    assert.equal(await confirmOnsitePayment(admin, terminal), "duplicate");
    assert.equal(await confirmOnsitePayment(admin, { ...terminal, reference: "POS-0043" }), "rejected");
    const paid = await db.select().from(payments).where(eq(payments.orderId, pickup.order.id));
    assert.equal(paid.length, 1);
    assert.equal(paid[0].amount, 7500);
    assert.equal(paid[0].providerRef, terminal.reference);
    assert.equal((paid[0].raw as { instrument: string }).instrument, "terminal");
    assert.equal((await db.select().from(notifications)).length, 0);
  });
});
