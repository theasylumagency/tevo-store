import { pickupId,tariffFixture } from "../fixtures/delivery-tariff";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { seal } from "../../src/lib/khidi/credentials";
import { readPublication } from "../../src/lib/catalog/published";
import { createOrder, getOrderAdmin, getOrderForCustomer, handleProviderCallback, orderUrl, startPayment } from "../../src/lib/orders/service";
import { cancelCustomerInstallment, pollTbcPayments, recordInstallmentSimulation } from "../../src/lib/orders/tbc-checkout";
import { flittSignature } from "../../src/lib/payments/flitt";
import { installmentTransport } from "../../src/lib/payments/tbc-installments";
import { bankOptions } from "../../src/lib/payments/providers";

test("Flitt and TBC use the normal order, release a declined hold, and commit the paid basket once", async t => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    PAYMENTS_MODE: "bank-sandbox", SESSION_SECRET: "local-payment-integration-fixture", PUBLIC_BASE_URL: "https://rodo.ge" });
  assert.equal(bankOptions("installment", "rodo").length, 0);
  process.env.TBC_INSTALLMENT_API_KEY_RODO = "fixture";
  process.env.TBC_INSTALLMENT_API_SECRET_RODO = "fixture";
  const db = await getDb(), catalog = await readPublication();
  const product = catalog.products[0], binding = randomUUID();
  Object.assign(product, { visible: true, price: { currency: "GEL", base: 137.49, promo: null },
    availability: { status: "in_stock", available_to_sell: 10 } });
  catalog.source = { kind: "khidi_api", mode: "showcase", orders: "staff_reservation" };
  await db.update(schema.storeCatalogs).set({ published: catalog, pairedStoreKey: "store-test" }).where(eq(schema.storeCatalogs.storeId, "rodo"));
  await db.insert(schema.khidiConnections).values({ storeId: "rodo", active: { id: binding, storeKey: "store-test",
    sealedBearer: seal("fixture-token", "rodo", binding + ":bearer") } });
  const input = { name: "გადახდის ტესტი", phone: "+995599000000", pickupId,deliveryMethod: "pickup" as const, termsVersion: "fixture",
    items: [{ productId: product.id, qty: 2 }], displayedPrices: { [product.id]: 13749 } };
  const sessions = new Map<string, number>();
  const holds = new Map<string, string>();
  let committed = 0, released = 0, available = 10, flitt = "processing", failCommit = false;
  t.mock.method(installmentTransport, "status", async (url: string) => ({ amount: 274.98, statusId: sessions.get(url.split("/").at(-2)!) }));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if(String(url).endsWith("?payments=routing")) return Response.json({revision:0,card:"auto",applePay:"bog",googlePay:"bog",bogInstallment:true,tbcInstallment:true});
    if(String(url).endsWith("?delivery=tariff")) return Response.json(tariffFixture());
    if (url === "https://test-api.tbcbank.ge/oauth/token") return Response.json({ access_token: "fixture-token" });
    const body = JSON.parse(String(init.body));
    if (url.startsWith("https://api.khidi.app/")) {
      const key = new Headers(init.headers).get("Idempotency-Key")!;
      if (body.action === "reserve") {
        assert.equal(body.items[0].unitPrice, 13749); assert.equal(body.items[0].quantity, 2);
        assert.match(body.orderNumber, /^R-/); assert.ok(["CARD", "BANK_INSTALLMENT"].includes(body.onlinePayment));
        assert.equal(holds.has(key), false); holds.set(key, "RESERVED"); available -= 2;
      } else if (body.action === "bank_release") { assert.equal(holds.get(key), "RESERVED"); holds.set(key, "RELEASED"); released++; available += 2; }
      else if (body.action === "bank_commit") {
        if (failCommit) { failCommit = false; return new Response("", { status: 503 }); }
        assert.equal(holds.get(key), "RESERVED"); committed++; holds.set(key, "REQUESTED");
        return Response.json({ status: "REQUESTED", fulfillmentRequestId: randomUUID() });
      } else assert.equal(body.action, "bank_status");
      return Response.json({ status: holds.get(key), expiresAt: new Date(Date.now() + 3600000).toISOString() });
    }
    if (url.startsWith("https://pay.flitt.com/")) {
      const req = body.request;
      assert.equal(req.signature, flittSignature(req));
      if (url.endsWith("/checkout/url")) {
        assert.equal(req.amount, 27498); assert.equal(req.delayed, "N");
        assert.ok(!req.response_url.includes("?t="));
        return Response.json({ response: { response_status: "success", checkout_url: "https://pay.flitt.com/checkout" } });
      }
      const data = { response_status: "success", merchant_id: 1549901, currency: "GEL", amount: "27498", actual_currency: "GEL",
        actual_amount: "27498", order_status: flitt, tran_type: "purchase", order_id: req.order_id };
      return Response.json({ response: { ...data, signature: flittSignature(data) } });
    }
    if (url.endsWith("/applications")) {
      assert.equal(body.priceTotal, 274.98); assert.equal(body.products[0].price, 137.49);
      const id = randomUUID(); sessions.set(id, 0);
      return Response.json({ sessionId: id }, { status: 201, headers: { location: "https://tbcganvadeba.ge/test/" + id } });
    }
    const id = url.split("/").at(-2)!;
    if (url.endsWith("/cancel")) sessions.set(id, 7);
    else { assert.ok(url.endsWith("/confirm")); sessions.set(id, 9); }
    return Response.json({ id: null });
  });

  const card = { ...input, checkoutId: randomUUID(), paymentMethod: "card" as const, bankProvider: "flitt-sandbox" };
  const first = await createOrder(card);
  assert.equal(first.redirectUrl, "https://pay.flitt.com/checkout");
  assert.equal((await createOrder(card)).order.id, first.order.id);
  assert.equal(available, 8);
  const customer = () => getOrderForCustomer(first.order.number!, first.order.accessToken);
  const id = (await getOrderAdmin(first.order.number!))!.payments[0].id;
  const callback = async () => {
    const data = { order_id: id, merchant_id: 1549901, order_status: "approved" };
    return handleProviderCallback("flitt-sandbox", new Request("https://rodo.ge/callback", { method: "POST",
      body: JSON.stringify({ ...data, signature: flittSignature(data) }) }));
  };
  await callback(); assert.equal((await customer())!.order.paymentStatus, "pending");
  flitt = "declined"; await callback();
  assert.equal((await customer())!.order.paymentStatus, "failed"); assert.equal(available, 10);
  await startPayment(first.order, "card", id);
  flitt = "approved"; failCommit = true;
  await customer(); await pollTbcPayments(); await customer();
  assert.equal((await customer())!.order.paymentStatus, "paid"); assert.equal(committed, 1);
  assert.equal((await db.select().from(schema.showcaseCheckouts)).length, 1);

  const loan = await createOrder({ ...input, checkoutId: randomUUID(), paymentMethod: "installment", bankProvider: "tbc-installment-sandbox" });
  assert.equal(loan.redirectUrl, orderUrl(loan.order));
  const read = () => getOrderForCustomer(loan.order.number!, loan.order.accessToken);
  const pending = (await read())!.payments[0];
  await cancelCustomerInstallment(loan.order, pending);
  assert.equal((await read())!.payments[0].status, "cancelled"); assert.equal(released, 2);
  await startPayment(loan.order, "installment", pending.id);
  const session = (await read())!.payments[0].providerRef!;
  for (const status of [2, 5, 9]) { sessions.set(session, status); assert.equal((await read())!.order.paymentStatus, "pending"); }
  sessions.set(session, 8); await pollTbcPayments(); await read();
  const paid = (await read())!;
  assert.equal(paid.order.paymentStatus, "paid"); assert.equal(paid.order.status, "new");
  assert.equal(paid.events.filter(e => e.toStatus === "new" && e.type === "payment").length, 1);
  assert.equal(available, 6); assert.equal(committed, 2);
  assert.equal((await db.select().from(schema.showcaseCheckouts)).length, 2);
  delete process.env.TBC_INSTALLMENT_API_KEY_RODO;
  delete process.env.TBC_INSTALLMENT_API_SECRET_RODO;
  process.env.TBC_INSTALLMENT_SIMULATOR_RODO = "1";
  const simulated = await createOrder({...input, checkoutId: randomUUID(), paymentMethod: "installment"});
  const simulation = await getOrderForCustomer(simulated.order.number!, simulated.order.accessToken);
  assert.equal(simulation!.payments[0].provider, "installment-simulation");
  await recordInstallmentSimulation(simulated.order, simulation!.payments[0], "succeeded", "staff-fixture");
  await recordInstallmentSimulation(simulated.order, simulation!.payments[0], "failed", "staff-fixture");
  assert.equal((await getOrderAdmin(simulated.order.number!))!.order.paymentStatus, "paid"); assert.equal(committed, 3);
  delete process.env.TBC_INSTALLMENT_SIMULATOR_RODO;
});
