// Disposable local store. The CI runner supplies Chrome, the database exists only for this process.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { testHomepage } from "./homepage-ui.mjs";
import { testVoice } from "./voice-ui.mjs";
import { testChoices } from "./choice-ui.mjs";
import { testSearchPilot } from "./search-pilot-ui.mjs";
import { testAnalytics } from "./analytics-ui.mjs";
import { testDecisionPaths } from "./decision-paths-ui.mjs";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3415";
const admin = randomUUID();
const editor = randomUUID();
const cron = randomUUID();
// Confirmed stock in the disposable test fixture only, never in the source catalog.
const fixtureDir = await mkdtemp(join(tmpdir(), "store-trust-ui-"));
const fixturePath = join(fixtureDir, "catalog.json");
const fixture = JSON.parse(await readFile("data/catalog.json", "utf8"));
const confirmed = fixture.products.find(p => p.id === "at-8425");
assert.ok(confirmed, "purchase test product exists");
confirmed.availability.status = "in_stock";
const unconfirmed = fixture.products.find(p => p.id !== confirmed.id && p.visible && p.price.base > 0 && p.availability.status === "confirm_with_store");
assert.ok(unconfirmed, "an unconfirmed purchase test product exists");
await writeFile(fixturePath, JSON.stringify(fixture));
const server = spawn(process.execPath, ["--require", "./scripts/voice-provider-fixture.cjs", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3415"], {
  stdio: "inherit",
  env: { ...process.env, STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", CATALOG_PATH: fixturePath,
    ELEVENLABS_API_KEY: "offline-scribe", ELEVENLABS_STT_MODEL:"scribe_v3",
    RODO_OPENAI_API_KEY: "offline-test", RODO_AI_MODEL: "fixture", ADMIN_PASSWORD: admin, CATALOG_EDITOR_PASSWORD: editor, SESSION_SECRET: randomUUID(), CRON_TOKEN: cron,
    SMS_PROVIDER: "off", EMAIL_TRANSPORT: "off", PAYMENTS_MODE: "off", REVIEW_MODE: "0", PUBLIC_BASE_URL: base },
});
const stopped = once(server, "exit");
let browser;
// Next keeps hidden copies of streamed routes in the DOM. Interact with the current view.
const visible = locator => locator.filter({ visible: true }).first();
const shopControls = '[role="search"], [data-testid="catalog-trigger"], a[href="/cart"], footer';
async function login(page, password, landing = "/admin/catalog") {
  await page.goto(base + "/admin/login?next=" + landing);
  await page.locator("#admin-content:visible").first().waitFor();
  assert.equal(await page.locator(shopControls).filter({ visible: true }).count(), 0);
  await visible(page.getByLabel("პაროლი")).fill(password);
  await visible(page.getByRole("button", { name: "შესვლა", exact: true })).click();
  // Match the pathname so a next query parameter cannot satisfy the redirect check.
  await page.waitForURL(url => url.pathname === landing);
  await visible(page.getByRole("heading", { name: landing === "/admin" ? "სამუშაო სივრცე" : "პროდუქტების მართვა" })).waitFor();
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) break;
    ready = await fetch(base + "/api/health").then(r => r.ok).catch(() => false);
    if (ready) break;
    await delay(500);
  }
  assert.ok(ready, "isolated store started");
  const health = await (await fetch(base + "/api/health")).json();
  assert.equal(health.presentation, process.env.STOREFRONT_PRESENTATION ?? "standard", "health reports the active presentation");
  const refresh = await fetch(base + "/api/revalidate", { method: "POST", headers: { Authorization: "Bearer " + cron } });
  assert.ok(refresh.ok);
  // Layout and focus assertions need actual scrollbar geometry, including reserved gutters.
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"],
    ignoreDefaultArgs: ["--hide-scrollbars"] });
  // An explicit context supports a second authenticated admin tab for conflict/recovery checks.
  await testSearchPilot({ browser, base });
  const adminContext = await browser.newContext();
  const page = await adminContext.newPage();
  const customer = await browser.newPage();
  customer.on("pageerror", error => console.error("Customer browser error:", error.message));
  // Use an explicit context so the editor's authenticated session can open another tab.
  const editorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobile = await editorContext.newPage();
  const path = "/admin/catalog/at-8425";
  const productUrl = base + "/p/mini-motobloki-agri-ag-3600b";
  const title = "სატესტო სათაური · AGRI AG-3600B";
  const publicName = async () => {
    await customer.goto(productUrl);
    return customer.locator("article h1:visible").first().innerText();
  };

  const loginHtml = await (await fetch(base + "/admin/login")).text();
  assert.ok(!loginHtml.includes("searchIndex"), "admin RSC payload excludes the storefront search index");
  const initial = await publicName();
  await visible(customer.getByRole("search")).waitFor();
  await login(mobile, editor, "/admin");
  await visible(mobile.getByText("ამჟამად გადასახედი დავალებები არ არის.")).waitFor();
  const menu = visible(mobile.getByRole("button", { name: "მენიუ", exact: true }));
  await menu.click();
  assert.equal(await menu.getAttribute("aria-expanded"), "true");
  assert.equal(await mobile.locator('.admin-nav a[href="/admin/orders"]').count(), 0);
  await mobile.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  await menu.click();
  await visible(mobile.getByRole("link", { name: "კატალოგი", exact: true })).click();
  await mobile.waitForURL(url => url.pathname === "/admin/catalog");
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  assert.equal(await mobile.locator(shopControls).filter({ visible: true }).count(), 0);
  await mobile.goto(base + "/admin/pricing");
  await mobile.waitForURL(url => url.pathname === "/admin/catalog");
  await visible(mobile.getByPlaceholder("სახელი, SKU ან მოდელი")).fill("AG-3600B");
  await visible(mobile.getByRole("button", { name: "ძებნა", exact: true })).click();
  await mobile.locator('a[href="' + path + '"]:visible').first().click();
  await mobile.locator('[name="override-name"]:visible').first().check();
  await visible(mobile.getByRole("textbox", { name: "სათაური", exact: true })).fill(title);
  await visible(mobile.getByLabel("ფასის წესი")).selectOption("fixed");
  await visible(mobile.getByLabel("დანამატი (₾)")).fill("15.25");
  await visible(mobile.getByRole("button", { name: "შენახვა და წინასწარი ნახვა" })).click();
  await mobile.waitForURL("**/preview");
  assert.equal(await mobile.locator("article h2:visible").first().innerText(), title);
  assert.equal(await mobile.getByRole("button", { name: "მონახაზის გამოქვეყნება" }).count(), 0);
  assert.equal(await publicName(), initial);
  await mobile.goto(base + "/admin/settings/khidi");
  await mobile.waitForURL(url => url.pathname === "/admin/login");
  await mobile.goto(base + "/admin/settings");
  await mobile.waitForURL(url => url.pathname === "/admin/login");

  console.log("Mobile draft saved, preview private, editor restricted.");
  await login(page, admin, "/admin");
  await page.goto(base + "/admin/settings");
  // Exercise missing-profile recovery explicitly now that RODO ships with a merchant.
  const sellerField = () => visible(page.locator('input[name="legal.idCode"]'));
  const saveSettings = async () => {
    await visible(page.getByTestId("settings-form").getByRole("button", { name: "შენახვა" })).click();
    await visible(page.getByRole("status").filter({ hasText: "შენახულია" })).waitFor();
  };
  const initialSellerId = await sellerField().inputValue();
  assert.equal(initialSellerId, "431952452");
  await sellerField().fill("");
  await saveSettings();
  await page.getByRole("link", { name: "ხიდთან დაკავშირება", exact: true }).click();
  await page.getByRole("heading", { name: "ხიდთან დაკავშირება" }).waitFor();
  assert.ok(await page.getByRole("button", { name: "განაცხადის გაგზავნა" }).isDisabled(), "incomplete seller/domain prevent sending an invitation");
  await page.getByRole("link", { name: "გამყიდველის რეკვიზიტების შევსება" }).click();
  await page.waitForURL("**/admin/settings#seller");
  await sellerField().fill(initialSellerId);
  await saveSettings();
  await page.goto(base + "/admin");
  await visible(page.locator('main a[href="/admin/catalog?status=draft"]')).click();
  // Follow the handoff directly into the catalog's existing draft filter.
  await visible(page.getByRole("heading", { name: "პროდუქტების მართვა" })).waitFor();
  assert.equal(await visible(page.locator('select[name="status"]')).inputValue(), "draft");
  await visible(page.locator('a[href="' + path + '"]')).click();
  await visible(page.getByRole("link", { name: "შენახული მონახაზის ნახვა" })).click();
  await page.waitForURL("**/preview");
  await visible(page.getByRole("button", { name: "მონახაზის გამოქვეყნება" })).click();
  await page.waitForURL("**/*?published=1");
  assert.equal(await publicName(), title);
  console.log("Administrator published the draft; public title verified.");
  const structured = await customer.locator('article:visible script[type="application/ld+json"]').first().textContent();
  assert.equal(JSON.parse(structured).offers.price, "564.25");
  await visible(page.getByLabel("აქციის ფასი (₾)")).fill("555");
  await visible(page.getByLabel("დასასრული · თბილისის დრო")).fill(new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 16));
  await visible(page.getByRole("button", { name: "აქციის გამოქვეყნება" })).click();
  await page.waitForURL(url => url.pathname === path && url.searchParams.get("sale") === "start");
  await visible(page.getByRole("button", { name: "აქციის დასრულება" })).waitFor();
  const saleShopper = await browser.newPage();
  saleShopper.on("pageerror", error => console.error("Sale shopper browser error:", error.message));
  await saleShopper.goto(productUrl);
  await visible(saleShopper.getByText(/წინა 30 დღის მინიმუმი/)).waitFor();
  assert.equal(JSON.parse(await saleShopper.locator('article:visible script[type="application/ld+json"]').first().textContent()).offers.price, "555.00");
  await saleShopper.goto(base + "/search?q=AG-3600B");
  await visible(saleShopper.locator('[data-product-card="at-8425"]').getByText(/წინა 30 დღის მინიმუმი/)).waitFor();
  await saleShopper.goto(productUrl);
  await visible(saleShopper.getByTestId("add-to-cart")).click();
  await saleShopper.goto(base + "/cart");
  assert.match(await visible(saleShopper.getByTestId("cart-total")).innerText(), /555/);
  await visible(page.getByRole("button", { name: "აქციის დასრულება" })).click();
  await page.waitForURL(url => url.pathname === path && url.searchParams.get("sale") === "stop");
  await visible(page.getByRole("button", { name: "აქციის გამოქვეყნება" })).waitFor();
  await saleShopper.goto(productUrl);
  assert.equal(JSON.parse(await saleShopper.locator('article:visible script[type="application/ld+json"]').first().textContent()).offers.price, "564.25");
  await saleShopper.close();
  console.log("Verified local sale, prior reference, cart pricing and cancellation.");
  await visible(customer.getByTestId("add-to-cart")).click();
  await customer.goto(base + "/cart");
  assert.match(await visible(customer.getByTestId("cart-total")).innerText(), /564[,.]25/);
  const blockedProduct = await browser.newPage();
  await blockedProduct.goto(base + "/p/" + unconfirmed.slug);
  await visible(blockedProduct.getByRole("link", { name: "ხელმისაწვდომობის დაზუსტება" })).waitFor();
  assert.equal(await visible(blockedProduct.getByTestId("add-to-cart")).isDisabled(), true);
  await customer.goto(base + "/checkout");
  await visible(customer.getByTestId("delivery-confirmation-required")).waitFor();
  assert.equal(await visible(customer.getByTestId("place-order")).isDisabled(), true);
  await visible(customer.locator('input[name="deliveryMethod"][value="pickup"]')).check();
  await customer.locator('[data-testid="place-order"]:visible:enabled').first().waitFor();
  // Request intake uses the blocked SKU without adding it to the cart or charging.
  await visible(blockedProduct.getByRole("link", { name: "ხელმისაწვდომობის დაზუსტება" })).click();
  await blockedProduct.waitForURL(url => url.pathname === "/request");
  await visible(blockedProduct.locator('input[name="name"]')).fill("მოთხოვნის ტესტი");
  await visible(blockedProduct.locator('input[name="phone"]')).fill("599000000");
  await visible(blockedProduct.locator('textarea[name="question"]')).fill("მარაგის დაზუსტება");
  await visible(blockedProduct.getByTestId("submit-purchase-request")).click();
  await blockedProduct.waitForURL(url => url.pathname.startsWith("/request/") && url.searchParams.has("t"));
  await visible(blockedProduct.getByTestId("purchase-request-receipt")).waitFor();
  const receiptUrl = blockedProduct.url();
  const requestId = new URL(receiptUrl).pathname.split("/").at(-1);
  const invalidReceipt = new URL(receiptUrl);
  invalidReceipt.searchParams.delete("t");
  await blockedProduct.goto(invalidReceipt.toString());
  await visible(blockedProduct.getByRole("heading", { name: "მოთხოვნა ვერ მოიძებნა" })).waitFor();
  const requestAdmin = await adminContext.newPage();
  await requestAdmin.goto(base + "/admin");
  await visible(requestAdmin.locator('main a[href="/admin/requests?status=new"]')).click();
  await visible(requestAdmin.getByTestId("purchase-requests-table")).waitFor();
  await visible(requestAdmin.locator('a[href="/admin/requests/' + requestId + '"]')).click();
  await requestAdmin.waitForURL(url => url.pathname === "/admin/requests/" + requestId);
  await visible(requestAdmin.locator('select[name="status"]')).selectOption("answered");
  await visible(requestAdmin.locator('textarea[name="response"]')).fill("სატესტო პასუხი");
  await visible(requestAdmin.getByTestId("save-request")).click();
  await requestAdmin.waitForURL(url => url.searchParams.get("result") === "saved");
  await blockedProduct.goto(receiptUrl);
  assert.equal(await visible(blockedProduct.getByTestId("purchase-request-response")).innerText(), "სატესტო პასუხი");
  const deniedEditor = await editorContext.newPage();
  await deniedEditor.goto(base + "/admin/requests/" + requestId);
  await deniedEditor.waitForURL(url => url.pathname === "/admin/login");
  await deniedEditor.close();
  // The offline shop cannot quote delivery. A pickup offer has an exact price,
  // survives the private-link round trip, and becomes an ordinary cash order.
  await requestAdmin.goto(base + "/admin/requests/" + requestId);
  const adminOffer = visible(requestAdmin.getByTestId("admin-offer"));
  await adminOffer.locator('input[name^="price:"]').fill("1200");
  await adminOffer.locator('select[name="deliveryMethod"]').selectOption("delivery");
  await adminOffer.locator('select[name="region"]').selectOption("მცხეთა-მთიანეთი");
  await adminOffer.locator('input[name="city"]').fill("მცხეთა");
  await adminOffer.locator('input[name="address"]').fill("სატესტო ქუჩა 1");
  await adminOffer.locator('textarea[name="fulfilment"]').fill("მომდევნო სამუშაო დღე");
  const offerFee = adminOffer.locator('input[name="deliveryFee"]');
  assert.equal(await offerFee.getAttribute("type"), "hidden");
  assert.equal(await offerFee.inputValue(), "");
  assert.match(await adminOffer.getByTestId("offer-preview-total").innerText(), /დასაზუსტებელია/);
  await adminOffer.locator('select[name="deliveryMethod"]').selectOption("pickup");
  assert.equal(await offerFee.inputValue(), "0.00");
  await adminOffer.locator('textarea[name="stockEvidence"]').fill("ტესტისთვის დადასტურებული რაოდენობა");
  await adminOffer.locator('input[name="confirmed"]').check();
  await visible(requestAdmin.getByTestId("issue-offer")).click();
  await requestAdmin.waitForURL(url => url.searchParams.get("offer") === "saved");
  await blockedProduct.goto(receiptUrl);
  const customerOffer = visible(blockedProduct.getByTestId("customer-offer"));
  await customerOffer.waitFor();
  assert.match(await customerOffer.innerText(), /1200 ₾/);
  assert.ok(!(await customerOffer.innerText()).includes("ტესტისთვის დადასტურებული რაოდენობა"));
  await customerOffer.locator('input[name="terms"]').check();
  await visible(blockedProduct.getByTestId("accept-offer")).click();
  await blockedProduct.waitForURL(url => url.pathname.startsWith("/order/") && url.searchParams.has("t"));
  const offerOrderUrl = blockedProduct.url();
  await visible(blockedProduct.getByTestId("order-thanks")).waitFor();
  const documentLink = visible(blockedProduct.locator('a[download^="order-"]'));
  const documentBody = decodeURIComponent((await documentLink.getAttribute("href")).split(",").slice(1).join(","));
  assert.ok(documentBody.includes("ხელშეკრულებაზე უარის თქმის ფორმა") && documentBody.includes("გარანტია და სერვისი"));
  assert.match(await visible(blockedProduct.getByTestId("order-total")).innerText(), /1200/);
  await blockedProduct.goto(receiptUrl);
  assert.equal(await visible(blockedProduct.getByRole("link", { name: "შეკვეთის ნახვა", exact: true })).getAttribute("href"), new URL(offerOrderUrl).pathname + new URL(offerOrderUrl).search);
  await requestAdmin.goto(base + "/admin");
  await visible(requestAdmin.locator('main a[href="/admin/orders?status=new"]')).click();
  await visible(requestAdmin.getByTestId("orders-table")).waitFor();
  assert.equal(requestAdmin.url(), base + "/admin/orders?status=new");
  await requestAdmin.goto(base + "/admin?status=new&q=fixture");
  await requestAdmin.waitForURL(url => url.pathname === "/admin/orders" && url.searchParams.get("q") === "fixture" && url.searchParams.get("status") === "new");
  await requestAdmin.close();
  await blockedProduct.close();
  // A delivery enquiry taken from the cart preserves its existing contents.
  await customer.goto(base + "/cart");
  await visible(customer.getByTestId("request-cart-offer")).click();
  await customer.waitForURL(url => url.pathname === "/request");
  await visible(customer.locator('input[name="name"]')).fill("კალათის ტესტი");
  await visible(customer.locator('input[name="phone"]')).fill("577000000");
  await visible(customer.getByTestId("submit-purchase-request")).click();
  await customer.waitForURL(url => url.pathname.startsWith("/request/"));
  await visible(customer.getByTestId("purchase-request-receipt")).waitFor();
  await customer.goto(base + "/cart");
  await visible(customer.getByTestId("cart-line")).waitFor();
  assert.match(await visible(customer.getByTestId("cart-total")).innerText(), /564[,.]25/);

  const pricing = await browser.newPage();
  await login(pricing, admin);
  await pricing.goto(base + "/admin/pricing");
  await visible(pricing.getByLabel("ფასის წესი")).selectOption("fixed");
  await visible(pricing.getByLabel("დანამატი (₾)")).fill("10");
  await visible(pricing.getByRole("button", { name: "შედეგის წინასწარი ნახვა" })).click();
  await visible(pricing.getByTestId("price-impact")).waitFor();
  assert.equal(await pricing.locator(shopControls).filter({ visible: true }).count(), 0);
  await visible(pricing.getByRole("link", { name: /ინდივიდუალური წესით/ })).click();
  assert.ok(await visible(pricing.getByRole("row").filter({ hasText: title })).innerText());
  await visible(pricing.getByRole("button", { name: /წესის გამოქვეყნება/ })).click();
  await pricing.waitForURL("**/admin/pricing?updated=1");
  await customer.goto(productUrl);
  const retained = await customer.locator('article:visible script[type="application/ld+json"]').first().textContent();
  assert.equal(JSON.parse(retained).offers.price, "564.25", "global publication preserves the product override");
  await pricing.goto(base + "/admin/pricing/history?sku=at-8425");
  assert.ok(await visible(pricing.getByRole("row").filter({ hasText: "პროდუქტის გამოქვეყნება" })).innerText());
  await pricing.goto(base + "/admin/unknown-workspace-page");
  await visible(pricing.getByRole("heading", { name: "გვერდი ვერ მოიძებნა" })).waitFor();
  assert.equal(await pricing.locator(shopControls).filter({ visible: true }).count(), 0);
  await page.reload(); // use the current store policy revision before restoring the product
  const baseline = visible(page.locator("li details").filter({ hasText: "საწყისი ვერსია" }));
  await baseline.locator("summary").click();
  await baseline.getByRole("button", { name: "მონახაზად აღდგენა" }).click();
  await page.waitForURL("**/preview");
  assert.equal(await page.locator("article h2:visible").first().innerText(), initial);
  assert.equal(await publicName(), title);
  await visible(page.getByRole("button", { name: "მონახაზის გამოქვეყნება" })).click();
  await page.waitForURL("**/*?published=1");
  assert.equal(await publicName(), initial);
  console.log("Verified mobile draft, private preview, admin publication, public price, cart and restoration.");
  await testHomepage({ page, customer, editor: mobile, browser, base });
  await testChoices({ browser, base });
  await testVoice({ admin: page, editor: mobile, customer, base, cron });
  await testAnalytics({ browser, admin: page, editor: mobile, base, productUrl: "/p/" + confirmed.slug });
  await testDecisionPaths({ browser, base, productUrl: "/p/" + confirmed.slug });
  await page.goto(base + "/admin/badges");
  await visible(page.locator('select[name="product"]')).selectOption(confirmed.id);
  const dailyReason = "დღის შერჩევა ბაღის სამუშაოსთვის.";
  await visible(page.getByLabel("რატომ გამოარჩიე?")).fill(dailyReason);
  await visible(page.getByRole("button", {name: "დღის პროდუქტის შენახვა"})).click();
  await visible(page.getByText("დღის პროდუქტი შენახულია.", {exact: true})).waitFor();
  await customer.goto(base);
  await visible(customer.locator("[data-home-preset]").getByText(dailyReason, {exact: true})).waitFor();
  await customer.goto(productUrl);
  await visible(customer.locator('article header [data-badge="daily"]').getByText(dailyReason)).waitFor();
  await customer.goto(base + "/search?q=AG-3600B");
  await visible(customer.locator('[data-product-card="at-8425"] [data-badge="daily"]')).waitFor();
  await mobile.goto(base + "/admin/badges");
  await mobile.waitForURL(url => url.pathname === "/admin/catalog");
  await visible(page.getByRole("button", {name: "გამორჩევის მოხსნა"})).click();
  await visible(page.getByText("გამორჩევა მოხსნილია.", {exact:true})).waitFor();
  await customer.goto(productUrl);
  await visible(customer.locator('article h1')).waitFor();
  assert.equal(await customer.locator('article:visible header [data-badge="daily"]:visible').count(), 0);
  await visible(page.getByRole("link", {name: "სეზონური შერჩევის რედაქტირება"})).click();
  await visible(page.getByLabel("სეზონის დაწყება · თბილისი")).waitFor();
  console.log("Verified daily pick publication, home, search, PDP, removal, editor restriction and seasonal controls.");
  await page.goto(base + "/admin/team");
  await visible(page.getByLabel("სახელი და გვარი")).fill("Test Owner");
  await visible(page.getByLabel("ელფოსტა")).fill("owner@example.test");
  await visible(page.getByLabel(/პაროლი/)).fill(admin);
  await visible(page.getByRole("button", { name: "ჩემი ანგარიშის შექმნა" })).click();
  await visible(page.getByRole("heading", { name: "თანამშრომლის მოწვევა" })).waitFor();
  await visible(page.getByLabel("სახელი და გვარი")).fill("Test Editor");
  await visible(page.getByLabel("ელფოსტა")).fill("test-editor@example.test");
  await visible(page.getByRole("button", { name: "მოწვევის ბმულის შექმნა" })).click();
  const inviteUrl = await visible(page.getByLabel("მოწვევის ბმული", { exact: true })).inputValue();
  await mobile.goto(inviteUrl);
  await visible(mobile.getByLabel(/პაროლი/)).fill(editor);
  await visible(mobile.getByRole("button", { name: "გააქტიურება და შესვლა" })).click();
  await mobile.waitForURL(url => url.pathname === "/admin");
  await mobile.goto(base + "/admin/team");
  await mobile.waitForURL(url => url.pathname === "/admin");
  await mobile.goto(base + "/admin/login");
  await visible(mobile.getByLabel("ელფოსტა")).fill("test-editor@example.test");
  await visible(mobile.getByLabel("პაროლი")).fill(editor);
  await visible(mobile.getByRole("button", {name: "შესვლა", exact: true})).click();
  await mobile.waitForURL(url => url.pathname === "/admin");
  console.log("Verified named admin setup, staff invitation, activation, editor access and personal login.");
} catch (error) {
  for (const context of browser?.contexts() ?? []) {
    for (const tab of context.pages()) {
      console.error("Visible page", new URL(tab.url()).pathname,
        await tab.locator("main:visible").first().innerText({ timeout: 2000 }).then(t => t.slice(0, 1500)).catch(() => "no visible main"));
    }
  }
  throw error;
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await stopped;
  await rm(fixtureDir, { recursive: true, force: true });
}

// The other CI builds exercise standard, lab and RODO. Check the preview once,
// after its disposable runner has finished with the standard production build.
if (process.env.GITHUB_ACTIONS === "true" && process.env.STOREFRONT_PRESENTATION === "standard" &&
    process.env.GITHUB_BASE_REF === "feature/agrotrade-preview") {
  await import("./test-agrotrade-build.mjs");
}
