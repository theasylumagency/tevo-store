// Run against a local AgroTrade production build with the sample catalogue.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const region = /\/(?:adjara|guria|imereti|kakheti|kvemo-kartli|racha|samtskhe|shida-kartli)\.[^/]+\.webp$/;
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 860 } });
    const photos = [];
    page.on("response", response => {
      if (region.test(response.url())) photos.push(response);
    });
    await page.goto(base, { waitUntil: "networkidle" });
    assert.equal(photos.length, 8);
    assert.match(photos[0].url(), /\/kakheti\./);
    for (const photo of photos) {
      assert.match(photo.headers()["cache-control"], /max-age=31536000.*immutable/);
      assert.equal((await photo.body()).length < 200000, width === 390);
    }
    const front = page.locator('#catalog img[data-layer="front"]');
    const buttons = page.locator("#catalog button");
    const cover = page.locator("#catalog a[data-region]");
    for (const index of [1, 2, 3, 4, 5, 6, 7, 0]) {
      const button = buttons.nth(index);
      await button.click();
      await front.waitFor();
      assert.equal(await front.evaluate(i => i.naturalWidth), width === 390 ? 960 : 1536);
      assert.equal(await page.locator("#catalog img").count(), 1);
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      const category = await button.evaluate(b => ({
        name: b.lastElementChild.textContent,
        href: b.nextElementSibling.getAttribute("href"),
        count: Number(b.nextElementSibling.textContent),
      }));
      assert.equal(await cover.getAttribute("href"), category.href);
      assert.equal(await cover.locator("h2").textContent(), category.name);
      const text = await cover.innerText();
      assert.ok(text.includes(`ყველა პროდუქტი (${category.count})`));
      assert.doesNotMatch(text, /₾/);
      const shortcuts = await page.locator("#catalog nav a").evaluateAll(links => links.map(link => ({
        href: link.getAttribute("href"),
        count: Number(link.textContent.match(/\((\d+)\)$/)?.[1]),
      })));
      assert.ok(shortcuts.every(t => t.href.startsWith(category.href + "/") && t.count > 0));
      assert.equal(shortcuts.reduce((sum, t) => sum + t.count, 0), category.count);
    }
    assert.equal(photos.length, 8, "switching should not fetch another photo");
    if (width === 390) {
      await buttons.nth(7).click();
      await front.waitFor();
      const warmed = Promise.withResolvers();
      page.on("response", response => {
        if (region.test(response.url()) && photos.length === 16) warmed.resolve();
      });
      await page.setViewportSize({ width: 1440, height: 860 });
      const timeout = setTimeout(() => warmed.reject(new Error("Missing full size scene after resize")), 10000);
      await warmed.promise.finally(() => clearTimeout(timeout));
      assert.equal(new Set(photos.map(r => r.url())).size, 16);
    }
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 390, height: 860 }, reducedMotion: "reduce" });
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  const seen = [];
  const gate = Promise.withResolvers();
  await page.route(region, async route => {
    const url = route.request().url();
    seen.push(url);
    if (url.includes("/adjara.")) await gate.promise;
    if (url.includes("/guria.")) return route.abort();
    if (url.includes("/racha.") && seen.filter(s => s.includes("/racha.")).length === 1) return route.abort();
    await route.continue();
  });
  await page.goto(base, { waitUntil: "networkidle" });
  assert.equal(seen.length, 1, "respect data saving");
  const buttons = page.locator("#catalog button");
  const front = page.locator('#catalog img[data-layer="front"]');
  await buttons.nth(3).click();
  const back = page.locator('#catalog img[data-layer="back"]');
  assert.match(await back.evaluate(i => i.currentSrc), /\/kakheti\./);
  await buttons.nth(2).click();
  await front.waitFor();
  gate.resolve();
  await page.waitForLoadState("networkidle");
  assert.match(await front.evaluate(i => i.currentSrc), /\/kvemo-kartli\./);
  await buttons.nth(4).click();
  await front.waitFor();
  assert.equal(await front.evaluate(i => i.naturalWidth), 1536, "retry failed mobile asset at desktop size");
  await buttons.nth(7).click();
  await page.locator("#catalog img").first().waitFor({ state: "detached" });
  assert.ok(await page.locator('#catalog a[href$="/welder"]').isVisible());
  await buttons.nth(0).click();
  await front.waitFor();
  assert.match(await front.evaluate(i => i.currentSrc), /\/kakheti\./);
  console.log("AgroTrade photo checks passed");
} finally {
  await browser.close();
}
