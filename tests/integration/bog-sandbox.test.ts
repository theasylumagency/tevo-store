import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { readPublication } from "../../src/lib/catalog/published";

import { changeStatus, createOrder, getOrderAdmin, getOrderForCustomer, handleProviderCallback, orderUrl, startPayment, unsyncedOrders } from "../../src/lib/orders/service";
import { purchaseUnits, receiptState, signedCallback } from "../../src/lib/payments/bog-sandbox";

test("BOG basket includes delivery and checks receipt amounts in tetri", () => {
  const order = { attemptId: randomUUID(), deliveryFee: 325, total: 3115,
    items: [{ productId: "sku", name: "part", qty: 3, unitPrice: 930 }] };
  assert.equal(purchaseUnits(order).total_amount, 31.15);
  assert.equal(purchaseUnits(order).delivery.amount, 3.25);
  assert.throws(() => purchaseUnits({ ...order, total: 100 }));
  const id = randomUUID();
  const receipt = { order_id: id, external_order_id: order.attemptId, order_status: { key: "completed" },
    purchase_units: { currency_code: "GEL", request_amount: "31.15", transfer_amount: "31.15" } };
  assert.equal(receiptState(receipt, id, order), "completed");
  assert.throws(() => receiptState({ ...receipt, external_order_id: randomUUID() }, id, order));
  for (const change of [{ currency_code: "USD" }, { request_amount: "1.00" }, { transfer_amount: "0" }]) {
    assert.throws(() => receiptState({ ...receipt, purchase_units: { ...receipt.purchase_units, ...change } }, id, order));
  }
  assert.equal(signedCallback(Buffer.from("{}"), "invalid"), null);
});

test("RODO checkout, bank return, retry and duplicate submission keep one paid operational order", async t => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    PAYMENTS_MODE: "bog-sandbox", PUBLIC_BASE_URL: "https://rodo.ge",
    BOG_SANDBOX_CLIENT_ID_RODO: "fixture", BOG_SANDBOX_CLIENT_SECRET_RODO: "fixture" });
  const db = await getDb();
  const catalog = await readPublication();
  const product = catalog.products[0];
  product.visible = true;
  product.price = { currency: "GEL", base: 123.45, promo: null };
  product.availability.status = "in_stock";
  product.availability.available_to_sell = 4;
  await db.update(schema.storeCatalogs).set({ published: catalog }).where(eq(schema.storeCatalogs.storeId, "rodo"));
  const input = { name: "ტესტი", phone: "+995599000000", termsVersion: "fixture", checkoutId: randomUUID(),
    items: [{ productId: product.id, qty: 2 }], displayedPrices: { [product.id]: 12345 },
    paymentMethod: "card" as const, deliveryMethod: "pickup" as const };
  const refs = new Map<string, string>();
  let result = "processing", loseReply = true;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://oauth2-sandbox.bog.ge/")) return Response.json({ access_token: "test-token" });
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-token");
    if (url === "https://api-sandbox.bog.ge/payments/v1/ecommerce/orders") {
      const data = JSON.parse(String(init.body));
      const key = new Headers(init.headers).get("Idempotency-Key")!;
      assert.equal(key, data.external_order_id);
      assert.equal(data.purchase_units.total_amount, 246.90);
      assert.equal(data.purchase_units.basket[0].unit_price, 123.45);
      assert.equal(data.callback_url, "https://rodo.ge/api/payments/bog-sandbox/callback");
      assert.equal(data.redirect_urls.success, data.redirect_urls.fail);
      if (!refs.has(key)) refs.set(key, randomUUID());
      if (loseReply) { loseReply = false; throw new Error("connection interrupted"); }
      const id = refs.get(key)!;
      return Response.json({ id, _links: { redirect: { href: "https://payment-sandbox.bog.ge/?order_id=" + id } } });
    }
    const bankId = url.split("/").pop();
    const attempt = [...refs].find(([, id]) => id === bankId);
    assert.ok(attempt);
    return Response.json({ order_id: bankId, external_order_id: attempt[0], order_status: { key: result },
      purchase_units: { currency_code: "GEL", request_amount: "246.9", transfer_amount: result === "completed" ? "246.90" : "0" } });
  });
  await assert.rejects(createOrder({ ...input, displayedPrices: { [product.id]: 100 } }), /cart_changed/);
  await assert.rejects(createOrder({ ...input, deliveryMethod: "delivery" }), /delivery_unconfirmed/);
  const first = await createOrder(input);
  const local = orderUrl(first.order);
  assert.equal(first.redirectUrl, local);
  const duplicate = await createOrder(input);
  assert.equal(duplicate.order.id, first.order.id);
  assert.match(duplicate.redirectUrl, /^https:\/\/payment-sandbox\.bog\.ge\//);
  const order = first.order;
  assert.equal(await getOrderForCustomer(order.number!, "wrong"), null);
  const customer = () => getOrderForCustomer(order.number!, order.accessToken);
  assert.equal((await customer())?.order.paymentStatus, "pending");
  assert.equal(refs.size, 1);
  assert.equal((await handleProviderCallback("bog-sandbox", new Request("https://rodo.ge/callback", { method: "POST", body: "{}" }))).status, 400);
  result = "rejected";
  const rejected = await customer();
  assert.equal(rejected?.order.paymentStatus, "failed");
  assert.equal(rejected?.order.status, "pending_payment");
  assert.equal((await unsyncedOrders()).length, 0);
  result = "processing";
  const failedId = rejected!.payments[0].id;
  await Promise.all([startPayment(order, "card", failedId), startPayment(order, "card", failedId)]);
  assert.equal(refs.size, 2);
  result = "completed";
  assert.equal((await customer())?.order.paymentStatus, "paid");
  result = "rejected";
  assert.equal((await customer())?.order.paymentStatus, "paid");
  const admin = await getOrderAdmin(order.number!);
  assert.equal(admin?.order.status, "new");
  assert.equal(admin?.events.filter(e => e.type === "payment").length, 2);
  assert.equal(admin?.payments.length, 2);
  const [outbound] = await unsyncedOrders();
  assert.equal(outbound.id, order.id);
  assert.equal(outbound.items[0].quantity, 2);
  assert.equal(outbound.total, 24690);
  assert.equal((await db.select().from(schema.orders)).length, 1);
  assert.ok((await db.select().from(schema.notifications)).some(n => n.orderId === order.id && n.event === "payment_succeeded"));
  for (const status of ["confirmed", "ready_for_pickup", "completed"] as const) await changeStatus(order.number!, status, null);
  assert.equal((await getOrderAdmin(order.number!))?.order.status, "completed");
});
