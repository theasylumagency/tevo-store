import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const visible = locator => locator.filter({ visible: true }).first();
const selectionKey = "choices:rodo:v1";

async function selection(page) {
  return page.evaluate(key => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : { savedIds: [], comparedIds: [] };
  }, selectionKey);
}

async function openProduct(page, base, product) {
  await page.goto(`${base}/p/${product.slug}`);
  await visible(page.getByRole("heading", { level: 1, name: product.name, exact: true })).waitFor();
  return visible(page.locator(`[data-choice-actions="${product.id}"]`));
}

async function addCompared(page, base, product) {
  const controls = await openProduct(page, base, product);
  await controls.getByRole("button", { name: /^შედარებაში დამატება/ }).click();
  await controls.getByRole("button", { name: /^შედარებიდან ამოღება/ }).waitFor();
}

async function comparison(page) {
  const view = visible(page.locator("[data-choice-comparison]"));
  await view.getByRole("table").waitFor();
  // Shared links stream their table before hydration. Enabled save controls
  // confirm that the provider and client focus handlers are attached.
  await view.getByRole("table").locator('tbody button[aria-pressed]:enabled').first().waitFor();
  return view;
}

async function checkValiko(page, view, count) {
  const section = view.locator("[data-valiko-comparison]");
  if (process.env.STOREFRONT_PRESENTATION !== "rodo" || count < 2) {
    assert.equal(await section.count(), 0);
    return;
  }
  await section.waitFor();
  const reading = section.locator("[data-valiko-reading]");
  assert.equal(await reading.count(), 0);
  assert.ok(await section.evaluate(s => {
    const table = s.parentElement.querySelector("table");
    return Boolean(table.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)
      && !s.closest('[role="region"][aria-label="პროდუქტების მახასიათებლების შედარება"]') && !["fixed", "sticky"].includes(getComputedStyle(s).position);
  }));
  await section.getByText("რით განსხვავდება?", { exact: true }).click();
  await reading.waitFor();
  const input = section.getByRole("textbox");
  await input.fill("ღირს მეტის გადახდა?");
  await input.press("Enter");
  await reading.waitFor();
  const priority = reading.getByRole("combobox");
  // Publication and pricing can change during the storefront tests.
  if (await priority.count()) {
    assert.equal(await priority.inputValue(), "");
    await priority.selectOption({ index: 1 });
    await reading.getByRole("heading", { level: 3, name: /^ჩემი არჩევანი/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await priority.selectOption("");
    assert.doesNotMatch(await reading.locator("h3").innerText(), /^ჩემი არჩევანი/);
  }
  await input.fill("წონა");
  await input.press("Enter");
  await reading.waitFor();
  assert.equal(await priority.count(), 0);
  assert.equal(await reading.count(), 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await section.scrollIntoViewIfNeeded();
  assert.equal(await input.inputValue(), "წონა");
  assert.equal(await reading.count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  await section.getByText("გასუფთავება", { exact: true }).click();
  await reading.waitFor({ state: "detached" });
}

async function assertFocused(locator, message) {
  await locator.page().waitForFunction(element => document.activeElement === element, await locator.elementHandle());
  assert.equal(await locator.evaluate(element => document.activeElement === element), true, message);
}

async function waitForScrollSettled(region, width) {
  const state = await region.evaluate(element => new Promise(resolve => {
    let previousLeft = element.scrollLeft;
    let previousTop = element.scrollTop;
    let stableFrames = 0;
    const deadline = performance.now() + 4000;
    const frame = () => {
      const left = element.scrollLeft;
      const top = element.scrollTop;
      stableFrames = left === previousLeft && top === previousTop ? stableFrames + 1 : 0;
      previousLeft = left;
      previousTop = top;
      if (stableFrames >= 4 || performance.now() >= deadline) {
        resolve({ settled: stableFrames >= 4, scrollLeft: left, scrollTop: top });
      } else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  assert.ok(state.settled, `${width}px: keyboard scroll did not settle: ${JSON.stringify(state)}`);
}

async function assertFocusedColumnVisible(locator, width) {
  const outcome = await locator.evaluate(element => new Promise(resolve => {
    const region = element.closest('[role="region"]');
    let previous = "";
    let stableFrames = 0;
    const deadline = performance.now() + 5000;
    const frame = () => {
      const corner = region.querySelector("thead th").getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const bounds = region.getBoundingClientRect();
      const measured = {
        focused: document.activeElement === element,
        left: box.left,
        right: box.right,
        visibleLeft: corner.right,
        visibleRight: bounds.left + region.clientLeft + region.clientWidth,
        scrollLeft: region.scrollLeft,
        scrollTop: region.scrollTop,
        clientWidth: region.clientWidth,
        scrollWidth: region.scrollWidth,
        offsetWidth: region.offsetWidth,
        tableWidth: region.querySelector("table").getBoundingClientRect().width,
      };
      const within = measured.focused && measured.left >= measured.visibleLeft - 1 && measured.right <= measured.visibleRight + 1;
      const signature = JSON.stringify(measured);
      stableFrames = within && signature === previous ? stableFrames + 1 : 0;
      previous = signature;
      if (stableFrames >= 4 || performance.now() >= deadline) {
        resolve({ visible: stableFrames >= 4, ...measured });
      } else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  assert.ok(outcome.visible, `${width}px: focused product link is covered by sticky labels or the client-area edge: ${JSON.stringify(outcome)}`);
}

/** Public customer journeys only; no inherited admin cookies, catalog mutations, orders or payments. */
export async function testChoices({ browser, base }) {
  const catalog = JSON.parse(await readFile(new URL("../data/catalog.json", import.meta.url), "utf8"));
  const candidates = catalog.products.filter(product => product.visible && product.product_type === "MOTOBLOCK" && product.specs.length > 0).slice(0, 5);
  const otherType = catalog.products.find(product => product.visible && product.product_type !== "MOTOBLOCK");
  const hidden = catalog.products.find(product => !product.visible);
  assert.equal(candidates.length, 5, "comparison fixtures include five published products of the same type");
  assert.ok(otherType && hidden, "cross-type and unpublished fixtures are available");

  // Resolve the fixtures against the current publication: preceding catalog tests may have changed pricing.
  const fixtureIds = [...candidates, otherType, hidden].map(product => product.id);
  const response = await fetch(`${base}/api/storefront/choices?${new URLSearchParams({ ids: fixtureIds.join(",") })}`);
  assert.equal(response.status, 200);
  const lookup = await response.json();
  assert.ok(!lookup.products.some(product => product.id === hidden.id), "public choice lookup excludes an unpublished product");
  assert.ok(lookup.missingIds.includes(hidden.id), "unpublished selection is an explicit missing record");
  const published = new Map(lookup.products.map(product => [product.id, product]));
  const [a, b, c, d, e] = candidates.map(product => published.get(product.id));
  const different = published.get(otherType.id);
  assert.ok([a, b, c, d, e, different].every(Boolean), "published choice fixtures resolve");

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  try {
    // Save from a public PDP, navigate through the customer shortcut, then survive a full reload.
    let controls = await openProduct(page, base, a);
    await controls.getByRole("button", { name: /^შენახულში დამატება/ }).click();
    await controls.getByRole("button", { name: /^შენახულიდან ამოღება/ }).waitFor();
    await visible(page.getByRole("navigation", { name: "არჩევანის ინსტრუმენტები" })).getByRole("link", { name: /შენახული/ }).click();
    await page.waitForURL(url => url.pathname === "/saved");
    let saved = visible(page.locator(`[data-saved-product="${a.id}"]`));
    await saved.waitFor();
    await page.reload();
    saved = visible(page.locator(`[data-saved-product="${a.id}"]`));
    await saved.waitFor();
    assert.deepEqual((await selection(page)).savedIds, [a.id], "saved IDs survive reload");

    // Removing the last saved product keeps an undo action, and undo restores focus to the product.
    await saved.getByRole("button", { name: /^შენახულიდან ამოღება/ }).click();
    const undo = visible(page.getByRole("button", { name: "დაბრუნება", exact: true }));
    await undo.waitFor();
    await assertFocused(undo, "removal focuses undo even when the saved list becomes empty");
    assert.deepEqual((await selection(page)).savedIds, []);
    await undo.click();
    saved = visible(page.locator(`[data-saved-product="${a.id}"]`));
    await saved.waitFor();
    await assertFocused(saved.getByRole("link", { name: a.name, exact: true }), "undo focuses the restored product link");
    console.log("Choices: PDP save, reload persistence, last-item removal and undo focus verified.");

    // Use real customer controls for the local comparison; one remaining item must retain its full rows.
    await addCompared(page, base, a);
    await addCompared(page, base, b);
    await page.goto(base + "/compare");
    let view = await comparison(page);
    assert.equal(await view.locator("thead th").count(), 3, "two selected products have two comparison columns");
    assert.ok(await view.locator('[data-comparison-row^="spec:"]').count() > 0, "real specifications are compared");
    await checkValiko(page, view, 2);
    const allRowCount = await view.locator("[data-comparison-row]").count();
    await view.getByRole("checkbox", { name: "მხოლოდ განსხვავებები" }).check();
    assert.ok(await view.locator("[data-comparison-row]").count() <= allRowCount);
    await view.getByRole("button", { name: `შედარებიდან ამოღება: ${b.name}`, exact: true }).click();
    await page.waitForFunction(element => element.querySelectorAll("thead th").length === 2
      && element.querySelector('input[type="checkbox"]')?.disabled === true, await view.elementHandle());
    assert.equal(await view.locator("thead th").count(), 2, "removal has completed before single-product assertions");
    assert.equal(await view.getByRole("checkbox", { name: "მხოლოდ განსხვავებები" }).isChecked(), false);
    assert.equal(await view.getByRole("checkbox", { name: "მხოლოდ განსხვავებები" }).isDisabled(), true);
    assert.ok(await view.locator('[data-comparison-row^="spec:"]').count() > 0, "single-product specifications remain visible after filtering and removal");
    await checkValiko(page, view, 1);
    await assertFocused(view.getByRole("heading", { level: 1 }), "comparison removal focuses the stable heading");
    assert.deepEqual((await selection(page)).comparedIds, [a.id]);

    // Shared URLs are independent of the browser list, including an explicitly empty shared selection.
    await page.goto(`${base}/compare?ids=${c.id},${d.id}`);
    view = await comparison(page);
    assert.equal(await view.locator("thead th").count(), 3);
    assert.deepEqual((await selection(page)).comparedIds, [a.id], "opening a shared comparison preserves personal selection");
    await view.getByRole("button", { name: "შედარების გასუფთავება", exact: true }).click();
    await page.waitForURL(url => url.pathname === "/compare" && url.searchParams.has("ids") && url.searchParams.get("ids") === "");
    await visible(page.getByRole("heading", { name: "შეარჩიე პროდუქტები შესადარებლად", exact: true })).waitFor();
    assert.deepEqual((await selection(page)).comparedIds, [a.id], "clearing the shared URL preserves personal selection");
    console.log("Choices: comparison rows, differences-to-one recovery and independent shared URLs verified.");

    // Cross-type and capacity guards explain the failure without silently replacing any existing choice.
    controls = await openProduct(page, base, different);
    await controls.getByRole("button", { name: /^შედარებაში დამატება/ }).click();
    await controls.getByText("ერთად ერთი ტიპის პროდუქტები შეადარე.", { exact: false }).waitFor();
    assert.deepEqual((await selection(page)).comparedIds, [a.id], "cross-type rejection preserves the previous choice");
    assert.equal(await controls.getByRole("button", { name: /^შედარებაში დამატება/ }).getAttribute("aria-pressed"), "false");
    for (const product of [b, c, d]) await addCompared(page, base, product);
    controls = await openProduct(page, base, e);
    const fifth = controls.getByRole("button", { name: /^შედარებაში დამატება/ });
    await fifth.click();
    await controls.getByText("შედარებაში მაქსიმუმ 4 პროდუქტი თავსდება.", { exact: false }).waitFor();
    await fifth.click();
    assert.deepEqual((await selection(page)).comparedIds, [a.id, b.id, c.id, d.id], "repeated fifth-item attempts preserve all four choices");
    assert.equal(await fifth.getAttribute("aria-pressed"), "false");
    console.log("Choices: cross-type and four-product limits preserve existing selections.");

    // On narrow screens the table alone scrolls, and a full value column fits beside the sticky labels.
    const mobileCases = [[390, [a, b]], [340, [a, b]]];
    if (process.env.STOREFRONT_PRESENTATION === "rodo") mobileCases.push([390, [a, b, c, d]]);
    for (const [width, products] of mobileCases) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${base}/compare?ids=${products.map(product => product.id).join(",")}`);
      view = await comparison(page);
      const region = view.getByRole("region", { name: "პროდუქტების მახასიათებლების შედარება" });
      await region.evaluate(async element => { await document.fonts.ready; element.scrollLeft = 0; });
      const metrics = await region.evaluate(element => {
        const corner = element.querySelector("thead th").getBoundingClientRect();
        const value = element.querySelector("tbody td").getBoundingClientRect();
        return {
          pageClient: document.documentElement.clientWidth,
          pageScroll: document.documentElement.scrollWidth,
          regionClient: element.clientWidth,
          regionScroll: element.scrollWidth,
          available: element.clientWidth - corner.width,
          columnWidth: value.width,
        };
      });
      assert.ok(metrics.pageScroll <= metrics.pageClient + 1, `${width}px: no horizontal page overflow`);
      assert.ok(metrics.regionScroll > metrics.regionClient, `${width}px: comparison overflow stays inside its scroll region`);
      assert.ok(metrics.columnWidth <= metrics.available + 1, `${width}px: one complete product column fits beside sticky labels (${metrics.columnWidth}/${metrics.available})`);
      await region.focus();
      await region.press("ArrowRight");
      await page.waitForFunction(() => [...document.querySelectorAll('[data-choice-comparison] [role="region"]')].some(element => element.getClientRects().length && element.scrollLeft > 0));
      // Chromium animates native keyboard scrolling. Focus the next control
      // after that motion finishes instead of racing its intermediate frames.
      await waitForScrollSettled(region, width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollLeft), 0, `${width}px: keyboard scrolling does not move the whole page`);
      const lastProductLink = view.locator("thead").getByRole("link", { name: products.at(-1).name, exact: true });
      await lastProductLink.focus();
      await assertFocusedColumnVisible(lastProductLink, width);
      await checkValiko(page, view, products.length);
    }
    console.log("Choices: 390px/340px containment, readable table columns and keyboard focus scrolling verified.");
  } catch (error) {
    console.error("Choice UI failure", new URL(page.url()).pathname,
      await visible(page.locator("main")).innerText({ timeout: 2000 }).then(text => text.slice(0, 1800)).catch(() => "no visible main"));
    throw error;
  } finally {
    await context.close();
  }
}
