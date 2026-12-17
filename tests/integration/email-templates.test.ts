import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getStore } from "../../src/config/store";
import { getDb, schema } from "../../src/db";
import { addDays, localDay } from "../../src/lib/messaging/schedule-rules";
import { saveSchedule } from "../../src/lib/messaging/schedules";
import { buildMessages } from "../../src/lib/messaging/templates";

test("order emails distinguish final installments, card payments and pickup, using each store's own contacts", async () => {
  Object.assign(process.env, { DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", SMS_PROVIDER: "off", EMAIL_TRANSPORT: "off" });
  const db = await getDb();
  const staff = { emails: ["staff@example.test"], telegram: [] };
  for (const [id, brand] of [["rodo", "RODO"], ["agrotrade", "აგროთრეიდი"]]) {
    const url = "https://" + id + ".example";
    Object.assign(process.env, { STORE_ID: id, PUBLIC_BASE_URL: url });
    const store = getStore(), number = store.orderPrefix + "-912345";
    const contact = { email: id + "@example.test", phone: id === "rodo" ? "000001" : "000002" };
    await db.insert(schema.storeSettings).values({ storeId: id, data: { contact } });
    const [order] = await db.insert(schema.orders).values({
      storeId: id, number, status: "new", paymentMethod: "installment", paymentStatus: "paid",
      deliveryMethod: "delivery", subtotal: 12045, deliveryFee: 1500, total: 13545,
      customerName: "Customer", customerPhone: "+995599000000", customerEmail: "customer@example.test",
      accessToken: id + "-private-token", shortCode: id + "1234",
    }).returning();
    const [item] = await db.insert(schema.orderItems).values({
      orderId: order.id, productId: "model", slug: "model", name: "A & B", quantity: 1, unitPrice: 12045, lineTotal: 12045,
    }).returning();
    const [customer, team] = buildMessages("payment_succeeded", order, [item], store, staff, "შეძენის პირობები");
    assert.match(customer.subject!, /განვადება დადასტურდა/);
    assert.match(customer.body, /მიტანის თარიღს/);
    assert.doesNotMatch(customer.body, /გასატანად/);
    assert.ok(customer.body.includes("შეძენის პირობები"));
    assert.ok(customer.html?.includes("A &amp; B"));
    assert.ok(customer.body.includes(url + "/o/" + order.shortCode));
    assert.match(customer.body, /მიწოდება: 15 ₾/);
    assert.match(team.body, /განვადება დადასტურდა/);
    for (const m of [customer, team]) {
      assert.ok(m.subject?.startsWith(brand + " · "));
      assert.ok(m.html?.includes(brand));
      for (const content of [m.body, m.html!]) {
        assert.match(content, /135,45 ₾/);
        assert.doesNotMatch(content, /გადახდილი|გადახდა მიღებულია|გადახდა წარმატებით/);
      }
    }
    assert.deepEqual(buildMessages("payment_succeeded", { ...order, paymentStatus: "pending" }, [item], store, staff), []);
    const [card] = buildMessages("payment_succeeded", { ...order, paymentMethod: "card" }, [item], store, staff);
    assert.match(card.subject!, /გადახდა მიღებულია/);
    assert.match(card.body, /გადახდილია 135,45 ₾/);
    assert.doesNotMatch(card.body, /განვადება|გადახდა ჩაბარებისას/);
    const cash = { ...order, paymentMethod: "cash", paymentStatus: "unpaid" };
    const [courier] = buildMessages("order_created", cash, [item], store, staff);
    assert.match(courier.body, /ჯამია 135,45 ₾.*გადახდა ჩაბარებისას/);
    assert.match(courier.body, /მიტანის თარიღს/);
    assert.doesNotMatch(courier.body, /გასატანად|გადახდილია/);
    assert.equal(buildMessages("order_created", order, [item], store, staff).length, 0);
    assert.equal(buildMessages("payment_succeeded", { ...cash, paymentStatus:"paid" }, [item], store, staff).length, 0);
    const [pickup] = buildMessages("status_changed", { ...order, deliveryMethod: "pickup", deliveryFee: 0,
      total: order.subtotal, status: "completed" }, [item], store, staff);
    assert.match(pickup.body, /გატანილია/);
    assert.match(pickup.body, /თვითგატანა: უფასო/);
    assert.doesNotMatch(pickup.html!, /მიწოდება|ჩაბარებულია/);

    const point = { id:"test", name:"<საწყობი>", address:"ქუჩა & 1", hours:"10–18" };
    const collection = { ...order, deliveryMethod:"pickup" as const, deliveryFee:0, total:order.subtotal, pickupPoint:point };
    const [paid, office, telegram] = buildMessages("payment_succeeded", collection, [item], store,
      { ...staff, telegram:["test"] });
    const [ready] = buildMessages("status_changed", { ...collection, status:"ready_for_pickup" }, [item], store, staff);
    const onsite = { ...collection, paymentMethod:"cash", paymentStatus:"unpaid" };
    const [collected] = buildMessages("status_changed", { ...onsite, status:"completed" }, [item], store, staff);
    assert.match(collected.subject!, /გატანილია/);
    assert.doesNotMatch(collected.body, /გადახდილია|გადახდა მიღებულია|გადახდა გატანისას/);
    const original = "შეძენის პირობები\n<საწყობი> · ქუჩა & 1 · 10–18";
    const [received] = buildMessages("order_created", onsite, [item], store, staff, original);
    const [confirmed] = buildMessages("status_changed", { ...onsite, status:"confirmed" }, [item], store, staff, original);
    assert.match(received.body, /ჯამია 120,45 ₾.*გადახდა გატანისას/);
    assert.match(received.subject!, /შეკვეთა მიღებულია/);
    assert.match(confirmed.subject!, /შეკვეთა დადასტურდა/);
    for (const m of [received, confirmed]) {
      assert.ok(m.body.endsWith(original));
      assert.equal(m.body.split("<საწყობი>").length, 2);
      assert.equal(m.html!.split("&lt;საწყობი&gt;").length, 2);
    }
    for (const m of [paid, received, confirmed]) {
      assert.match(m.body, /შეამოწმეთ შეკვეთის სტატუსი.*„მზადაა გასატანად“/);
      assert.doesNotMatch(m.body, /დაელოდეთ|მიტანის თარიღს/);
    }
    assert.match(ready.body, /მოსვლამდე დაგვიკავშირდით/);
    assert.doesNotMatch(ready.body, /დაელოდეთ|მიტანის თარიღს/);
    for (const message of [paid, office, ready]) {
      assert.match(message.body, /<საწყობი> · ქუჩა & 1 · 10–18/);
      assert.match(message.html!, /&lt;საწყობი&gt; · ქუჩა &amp; 1 · 10–18/);
      assert.doesNotMatch(message.html!, /<საწყობი>/);
    }
    assert.match(telegram.body, /&lt;საწყობი&gt; · ქუჩა &amp; 1 · 10–18/);
    const [cancelled] = buildMessages("status_changed", { ...collection, status:"cancelled" }, [item], store, staff);
    assert.doesNotMatch(cancelled.body, /<საწყობი>/);
    assert.match(cancelled.body, /საწყობში მისვლა აღარ არის საჭირო/);
    assert.doesNotMatch(cancelled.body, /დაბრუნება დადასტურდა/);
    const [refunded] = buildMessages("status_changed", { ...order, status:"cancelled", paymentStatus:"refunded" }, [item], store, staff);
    assert.match(refunded.body, /თანხის დაბრუნება დადასტურდა/);
    const [cancelledCash] = buildMessages("status_changed", { ...cash, status:"cancelled" }, [item], store, staff);
    assert.match(cancelledCash.body, /კურიერს აღარ დაელოდოთ/);
    assert.doesNotMatch(cancelledCash.body, /თანხის დაბრუნება|საწყობში/);

    await saveSchedule({ action: "confirm", actor: "test", kind: "date", item: 0, number, revision: 0, day: addDays(localDay(), 1) });
    const [notice] = await db.select().from(schema.notifications).where(eq(schema.notifications.orderId, order.id));
    assert.equal(notice.event, "delivery_date");
    assert.ok(notice.subject?.startsWith(brand + " · "));
    assert.ok(notice.html?.includes(contact.email));
    assert.ok(notice.html?.includes(contact.phone));
    assert.ok(notice.html?.includes(url + "/order/" + number));
  }
});
