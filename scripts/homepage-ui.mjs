import { testValiko } from "./valiko-ui.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const visible = locator => locator.filter({ visible: true }).first();
async function capture(page, filename) {
  if (!process.env.HOMEPAGE_QA_DIR) return;
  await mkdir(process.env.HOMEPAGE_QA_DIR, { recursive: true });
  await page.screenshot({ path: path.join(process.env.HOMEPAGE_QA_DIR, filename), fullPage: true });
}
async function assertHomeGuardrails(home, context) {
  await home.waitFor({ state: "visible" });
  const presentation = process.env.STOREFRONT_PRESENTATION ?? "standard";
  assert.equal(await home.getAttribute("data-home-presentation"), presentation,
    `${context}: presentation matches the build selection`);
  assert.equal(await home.getAttribute("data-home-renderer"), presentation, `${context}: independent renderer selected`);
  assert.equal(await home.locator("[data-store-wordmark], [data-testid=lab-masthead]").count(), 0,
    `${context}: homepage is content, not a nested store identity`);
  assert.equal(await home.locator("h1").count(), 1, `${context}: exactly one page heading`);
  const entry = home.getByTestId("decision-entry");
  assert.equal(await entry.count(), 1, `${context}: one permanent decision entry`);
  if (presentation !== "standard") {
    const dialogue = home.getByTestId("lab-dialogue");
    assert.equal(await dialogue.count(), 1, `${context}: one dialogue-first search entry`);
    assert.equal(await home.locator('form[action="/search"]').count(), 1, `${context}: no duplicated home search`);
    assert.ok(await dialogue.locator('input[name="q"]').count(), `${context}: genuine search field`);
    const headline = (await home.locator("h1").innerText()).replace(/\s+/g, " ").trim();
    assert.equal(headline, presentation === "rodo" ? "შენი საქმე. მეტი შესაძლებლობა" : "შენი საქმე. მეტი შესაძლებლობა.");
    assert.equal(await entry.locator('form[action="/search"]').count(), 0, `${context}: no second model-search form`);
    assert.ok(await entry.locator('a[href="/choose"]').count(), `${context}: optional exploration path`);
    const order = await home.evaluate(el => {
      const hero = el.querySelector('[data-testid="lab-hero"]');
      const entry = el.querySelector('[data-testid="decision-entry"]');
      const catalog = el.querySelector('[data-home-block="catalog"]');
      const offer = el.querySelector('[data-home-block="offer"]');
      const precedes = (a,b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
      return { heroBeforeEntry: precedes(hero,entry), heroBeforeCatalog: precedes(hero,catalog),
        entryBeforeCatalog: precedes(entry,catalog), hasOffer: !!offer, heroBeforeOffer: precedes(hero,offer), offerBeforeEntry: precedes(offer,entry) };
    });
    assert.ok(order.heroBeforeEntry && order.heroBeforeCatalog, `${context}: dialogue remains first`);
    const preset = await home.getAttribute("data-home-preset");
    if (preset === "catalog") assert.equal(order.entryBeforeCatalog, presentation === "rodo", `${context}: brand-specific catalog placement is honored`);
    if (preset === "guide") assert.ok(order.entryBeforeCatalog, `${context}: work priority is honored`);
    if (presentation === "rodo") {
      assert.equal(await entry.locator('[data-lab-path-grid] > div').count(), 4, "all four decision paths exist");
      assert.ok(await entry.getByRole("heading", { name: "ვარჩევ ტექნიკას" }).count());
      assert.equal(await dialogue.locator('input[name="q"]').getAttribute("placeholder"), "მოდელი, კოდი, ნაწილი ან სამუშაო");
      assert.ok(await home.locator('a[href="/info/warranty"]').count());
      const fits = await entry.locator('[data-lab-path-grid]').evaluate(grid => {
        const cards = [...grid.children];
        return grid.clientWidth >= grid.scrollWidth - 1 && cards.every(card => card.scrollWidth <= card.clientWidth + 1);
      });
      assert.ok(fits, "RODO paths fit their container");
      const orderV2 = await home.evaluate(el => {
        const paths = el.querySelector('[data-testid="decision-entry"]');
        const iron = el.querySelector('[data-testid="iron-in-numbers"]');
        const valiko = el.querySelector('#valiko');
        const catalog = el.querySelector('[data-home-block="catalog"]');
        const precedes = (a,b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        return (!iron || (precedes(paths, iron) && precedes(iron, valiko))) && precedes(paths, valiko) && precedes(valiko, catalog);
      });
      assert.ok(orderV2, "RODO's editorial layout follows the approved v2 order");
    }
    if (preset === "offer" && order.hasOffer) assert.ok(order.heroBeforeOffer && order.offerBeforeEntry, `${context}: offer priority is honored without replacing dialogue`);
  } else {
    assert.equal(await entry.locator('form[action="/search"]').count(),1,`${context}: direct search`);
  }
  assert.equal(await home.locator('[data-home-block="guide"]').count(),0,`${context}: no duplicated work block`);
  const contact=entry.getByTestId("home-contact");
  if(await contact.count())assert.ok(await contact.locator('a[href^="tel:"],a[href^="mailto:"]').count(),`${context}: contact is actionable`);
  assert.ok(await entry.getByRole("heading",{name:"სამუშაო მაქვს"}).count(),`${context}: task entry`);
  assert.ok(await entry.getByRole("heading",{name:"ტექნიკა მაქვს"}).count(),`${context}: equipment entry`);
  const catalogHref = presentation === "rodo" ? "#catalog" : "/search";
  assert.ok(await home.locator(`a[href="${catalogHref}"]`).filter({ visible: true }).count(), `${context}: visible full-catalog escape`);
  const width = await home.evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth }));
  assert.ok(width.scroll <= width.client + 1, `${context}: no horizontal content overflow (${width.scroll}/${width.client})`);
}
async function assertShell(page, canvas) {
  const presentation = process.env.STOREFRONT_PRESENTATION ?? "standard";
  const header = visible(page.locator("[data-storefront-header]"));
  const footer = visible(page.locator("[data-storefront-footer]"));
  const wordmark = visible(header.locator("[data-store-wordmark]"));
  await wordmark.waitFor();
  await footer.waitFor();
  assert.equal(await header.getAttribute("data-storefront-header"), presentation);
  assert.equal(await footer.getAttribute("data-storefront-footer"), presentation);
  assert.equal(await page.locator("[data-store-wordmark]:visible").count(), 1, "one visible storefront identity");
  if (presentation !== "standard") {
    const shell = visible(page.locator(`[data-storefront-shell="${presentation}"]`));
    const main = visible(shell.locator(`#main-content[data-storefront-presentation="${presentation}"]`));
    await main.waitFor();
    const hero = main.getByTestId("lab-hero").filter({ visible: true });
    await hero.first().waitFor({ state: canvas === "home" ? "visible" : "hidden" });
    assert.equal(await wordmark.textContent(), presentation === "rodo" ? "RODO." : "ASYLUM.");
    assert.equal(await shell.locator(`[data-navigation-renderer="${presentation}"]`).count(), 1);
    assert.ok(await footer.getByText(/^მაღაზია:/).count(), "operational store name remains disclosed");
    const palette = await shell.evaluate(el => {
      const header = el.querySelector("[data-storefront-header]");
      const footer = el.querySelector("[data-storefront-footer]");
      const opening = [...el.querySelectorAll('[data-testid="lab-hero"]')].find(hero => hero.getClientRects().length)?.parentElement;
      const bg = e => e ? getComputedStyle(e).backgroundColor : null;
      const accent = e => getComputedStyle(e).getPropertyValue("--lab-orange").trim();
      return { header: bg(header), footer: bg(footer), opening: bg(opening), accent: accent(header), canvas: bg(el) };
    });
    assert.equal(palette.header, palette.footer, "header and footer share the same dark surface");
    assert.equal(palette.accent, "#ff7830", "one industrial accent system");
    if (canvas === "home") {
      assert.equal(palette.opening, palette.header, "home opens on the same uninterrupted surface as header");
      const distance = await hero.first().evaluate(el => {
        const opening = el.parentElement;
        const header = document.querySelector("[data-storefront-header]");
        return Math.abs(opening.getBoundingClientRect().top - header.getBoundingClientRect().bottom);
      });
      assert.ok(distance <= 1, "opening is visually connected to the header");
    }
    assert.equal(await shell.locator("#main-content").count(), 1, "one main landmark, not a duplicate fallback");
  } else {
    assert.equal(await page.locator("[data-storefront-shell]").count(), 0, "no Lab shell in reference presentation");
  }
  const pageWidth = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(pageWidth.scroll <= pageWidth.client + 1, `shell has no horizontal overflow (${pageWidth.scroll}/${pageWidth.client})`);
}

async function assertRodoV3(page, home) {
  const original = page.viewportSize();
  try {
    for (const width of [390,768,1280,1920,2560]) {
      await page.setViewportSize({width,height:900});
      await assertHomeGuardrails(home, "RODO v3 " + width);
      const result = await home.evaluate(async el => {
        await document.fonts.ready;
        const hero = el.querySelector('[data-testid="rodo-hero-visual"]');
        const image = hero?.querySelector("img");
        const paths = [...el.querySelectorAll("[data-lab-path-grid] > div")];
        const groups = [...el.querySelectorAll("[data-rodo-group]")];
        const cards = [...(groups[0]?.querySelectorAll("[data-product-card]") ?? [])];
        const zones = cards.map(card => ({ top: card.getBoundingClientRect().top, spec: card.querySelector('[data-card-zone="specs"]').getBoundingClientRect().top, price: card.querySelector('[data-card-zone="commerce"]').getBoundingClientRect().top }));
        return { hero: !!hero && !!image, widths: paths.map(p=>p.getBoundingClientRect().width), heights: paths.map(p=>p.getBoundingClientRect().height),
          groupSizes: groups.map(g=>g.querySelectorAll("[data-product-card]").length), zones,
          bleed: [...el.querySelectorAll('[data-testid="iron-in-numbers"],#valiko')].every(s=>getComputedStyle(s,"::before").boxShadow!=="none"),
          overflow: document.documentElement.scrollWidth-document.documentElement.clientWidth };
      });
      assert.ok(result.hero && result.bleed && result.overflow <= 1, "hero and wide dark bands fit");
      assert.ok(result.groupSizes.length>=1 && result.groupSizes.every(n=>n<=4), "at least one shelf, at most four cards each");
      if(width>=1280) {
        assert.ok(Math.max(...result.widths)-Math.min(...result.widths)<=1 && Math.max(...result.heights)-Math.min(...result.heights)<=1,"equal decision cards");
        if(result.zones.length>1) for(const field of ["top","spec","price"]) {
          const values=result.zones.map(z=>z[field]);
          assert.ok(Math.max(...values)-Math.min(...values)<=2,"aligned card zone: "+field);
        }
      }
      if(width===390 || width===1920 || width===2560) await capture(page,"rodo-v3-"+width+".png");
    }
  } finally { if(original) await page.setViewportSize(original); }
}

async function homePresentationMetrics(home) {
  const metrics = await home.evaluate(async element => {
    await document.fonts.ready;
    const heading = element.querySelector("h1");
    const grid = element.querySelector('[data-home-block="picks"] ul');
    if (!heading || !grid) return null;
    const headingStyle = getComputedStyle(heading);
    return {
      h1FontSize: headingStyle.fontSize,
      h1LineHeight: headingStyle.lineHeight,
      productGridColumns: getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length,
    };
  });
  assert.ok(metrics, "heading and shared product grid are available for preview comparison");
  return metrics;
}
async function waitForCatalogHeading(page) {
  await page.waitForFunction(() => [...document.querySelectorAll("#home-catalog-title")].some(el => {
    const rect = el.getBoundingClientRect();
    return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
  }));
}
/** The presentation is a deployment concern, not a design-selection admin feature. */
async function testPublicCatalogDesign({ customer, base }) {
  const presentation = process.env.STOREFRONT_PRESENTATION ?? "standard";
  const browser = customer.context().browser();
  assert.ok(browser, "browser is available for the independent catalog test");
  const context = await browser.newContext();
  try {
    const shopper = await context.newPage();
    await shopper.goto(base);
    await assertShell(shopper, "home");
    const rodo = presentation === "rodo";
    const browse = visible(shopper.locator(rodo ? 'main a[href="#catalog"]' : 'main a[href="/search"]'));
    await browse.click();
    if (rodo) {
      await shopper.waitForURL(url => url.pathname === "/" && url.hash === "#catalog");
      await waitForCatalogHeading(shopper);
      assert.equal(await shopper.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "smooth");
      await shopper.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await shopper.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "auto");
      await shopper.goto(base + "/search?q=%20");
      await shopper.waitForURL(url => url.pathname === "/" && url.hash === "#catalog");
      await waitForCatalogHeading(shopper);
    } else {
      await shopper.waitForURL(url => url.pathname === "/search");
      await assertShell(shopper, "inner");
    }
    const directory = rodo ? "#catalog" : 'section[aria-labelledby="search-directory-title"]';
    const categoryLink = visible(shopper.locator(directory + ' a[href^="/catalog/"]'));
    await categoryLink.waitFor();
    const category = await categoryLink.getAttribute("href");
    assert.ok(category, "real category is available");
    if (rodo) {
      await shopper.goto(base + "/search?q=zzzzz8723");
      await visible(shopper.getByRole("link", { name: "ძიების შეცვლა" })).click();
      await shopper.waitForFunction(() => document.activeElement?.id === "rodo-search-query");
      assert.equal(await shopper.locator("#rodo-search-query:focus").inputValue(), "zzzzz8723");
    }
    const alternate = presentation === "standard" ? "asylum-lab" : "standard";
    await shopper.goto(base + category + "?presentation=" + alternate);
    const intro = visible(shopper.locator("[data-catalog-presentation]"));
    await intro.waitFor();
    assert.equal(await intro.getAttribute("data-catalog-presentation"), presentation, "only the deployment selects the catalog design");
    assert.equal(await intro.getAttribute("data-catalog-kind"), "category");
    assert.equal(await visible(shopper.locator("[data-storefront-header]")).getAttribute("data-storefront-header"), presentation);
    assert.equal(await visible(shopper.locator("[data-storefront-footer]")).getAttribute("data-storefront-footer"), presentation);
    assert.equal(await visible(shopper.locator("#main-content")).getAttribute("data-storefront-presentation"), presentation);
    await visible(shopper.locator("[data-product-card]")).waitFor();
    await assertShell(shopper, "inner");
    await capture(shopper, "catalog-public-desktop.png");
    const typeLink = visible(shopper.getByRole("navigation", { name: "პროდუქტის ტიპები" }).getByRole("link"));
    const type = await typeLink.getAttribute("href");
    assert.ok(type, "real type link is available");
    await shopper.setViewportSize({ width: 390, height: 844 });
    await shopper.goto(base + type);
    await visible(shopper.locator('[data-catalog-kind="type"]')).waitFor();
    assert.equal(await intro.getAttribute("data-catalog-presentation"), presentation);
    await visible(shopper.locator("[data-product-card]")).waitFor();
    const pageWidth = await shopper.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    assert.ok(pageWidth.scroll <= pageWidth.client + 1, "public type page does not overflow");
    await assertShell(shopper, "inner");
    await capture(shopper, "catalog-type-public-mobile.png");
    await visible(shopper.locator("[data-store-wordmark]")).click();
    await shopper.waitForURL(url => url.pathname === "/");
    await assertShell(shopper, "home");
    console.log("Public category/type presentation, navigation and mobile width verified.");
  } finally {
    await context.close();
  }
}

async function assertIronComposition(root, columns) {
  const iron = root.getByTestId("iron-in-numbers");
  await iron.waitFor();
  const layout = await iron.evaluate(section => {
    const grid = section.querySelector("[data-iron-grid]");
    const cards = Array.from(grid.querySelectorAll("[data-iron-product]"));
    return {
      columns: getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length,
      cards: cards.map(card => ({
        facts: Array.from(card.querySelectorAll("[data-iron-spec]")).map(s => s.getAttribute("data-iron-spec")),
        figures: card.querySelectorAll("[data-iron-drawing] svg").length,
        width: card.clientWidth, scroll: card.scrollWidth,
        links: card.querySelectorAll('a[href^="/p/"]').length,
      })),
    };
  });
  assert.equal(layout.columns, columns, "iron exhibition uses the intended column count");
  for (const card of layout.cards) {
    assert.equal(card.facts.length, 2, "only two visible technical facts");
    assert.equal(new Set(card.facts).size, 2, "no repeated fact");
    assert.equal(card.figures, 1);
    assert.equal(card.links, 1);
    assert.ok(card.scroll <= card.width + 1, "iron card fits its available width");
  }
}

async function ironIds(root) {
  const section = root.getByTestId("iron-in-numbers");
  await section.waitFor({ state: "visible" });
  return section.locator("[data-iron-product]").evaluateAll(cards => cards.map(card => card.getAttribute("data-iron-product")));
}

export async function testHomepage({ page, customer, editor, browser, base }) {
  const adminPath = "/admin/homepage";
  const lab = ["asylum-lab", "rodo"].includes(process.env.STOREFRONT_PRESENTATION);
  const introTitleLabel = lab ? "სარედაქციო სათაური" : "მთავარი სათაური";
  const home = customer.locator("[data-home-preset]:visible").first();
  await customer.goto(base);
  assert.equal(await home.getAttribute("data-home-preset"), "catalog");
  await assertHomeGuardrails(home, "published catalog");
  await assertShell(customer, "home");
  if (process.env.STOREFRONT_PRESENTATION === "rodo") {
    await assertRodoV3(customer,home);
    const heroPhoto = home.getByTestId("rodo-hero-visual").locator("img");
    assert.equal(await heroPhoto.getAttribute("src"), "/rodo/v3/hero-image.webp", "approved RODO hero is the default");
    await heroPhoto.evaluate(img => img.decode());
    const campaign = await heroPhoto.evaluate(img => ({
      loading: img.loading, priority: img.fetchPriority, source: new URL(img.currentSrc).searchParams.get("url"),
      hasSizes: !!img.sizes && img.srcset.includes("640w"),
    }));
    assert.deepEqual(campaign, { loading: "eager", priority: "high", source: "/rodo/v3/hero-image.webp", hasSizes: true });
  }
  const initialIron = lab ? await ironIds(home) : [];
  if (lab) {
    const filmPage = await browser.newPage();
    try { await testValiko(filmPage, base); } finally { await filmPage.close(); }
    const rodo = process.env.STOREFRONT_PRESENTATION === "rodo";
    const motoblock = rodo ? "at-8605" : "at-7171";
    const motoblockSlug = rodo ? "motobloki-amur-170gs" : "motobloki-hiromiki-mq170gs";
    assert.deepEqual(initialIron, [motoblock, "at-7216", "at-7193", "at-7936"], "default iron selection follows the four reference products");
    const iron = home.getByTestId("iron-in-numbers");
    assert.equal(await iron.locator("figcaption").count(), initialIron.length, "every schematic is explicitly labeled");
    assert.equal(await iron.locator('[data-iron-product="at-7936"] [data-iron-spec="max_speed_kmh"] dd').innerText(), "65 კმ/სთ");
    assert.equal(await iron.locator('[data-iron-product="at-7193"] [data-iron-spec="capacity_l"]').count(), 0, "absent structured specs are not invented");
    assert.equal(await iron.locator(`[data-iron-product="${motoblock}"] a[href="/p/${motoblockSlug}"]`).count(), 1);
    await assertIronComposition(home, 2);
  } else {
    assert.equal(await home.locator("#valiko").count(), 0);
    assert.equal(await home.getByTestId("iron-in-numbers").count(), 0, "reference storefront stays unchanged");
  }
  await testPublicCatalogDesign({ customer, base });
  await capture(customer, "homepage-public-desktop.png");
  const initialViewport = customer.viewportSize();
  try {
    await customer.setViewportSize({ width: 390, height: 844 });
    await assertHomeGuardrails(home, "published catalog at 390px");
    await assertShell(customer, "home");
    if (lab) {
      const iron = home.getByTestId("iron-in-numbers");
      const width = await iron.evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      assert.ok(width.scroll <= width.client + 1, "mobile iron cards do not overflow");
      assert.deepEqual(await ironIds(home), initialIron);
      if (process.env.STOREFRONT_PRESENTATION === "rodo") {
        await assertIronComposition(home, initialIron.length);
        const diagrams = home.locator("[data-iron-grid]").first();
        assert.ok(await diagrams.evaluate(grid => {
          const width = grid.firstElementChild.getBoundingClientRect().width;
          return width > grid.clientWidth * 0.75 && width < grid.clientWidth
            && grid.scrollWidth > grid.clientWidth && getComputedStyle(grid).scrollSnapType.startsWith("x");
        }), "diagram carousel previews the next item");
        const products = home.locator("[data-home-products]").first();
        assert.ok(await products.evaluate(grid => {
          const boxes = [...grid.children].map(card => card.getBoundingClientRect());
          return boxes.length > 0 && grid.scrollWidth <= grid.clientWidth + 1 &&
            boxes.every((box, index) => box.width >= grid.clientWidth - 1 &&
              (!index || box.top >= boxes[index - 1].bottom - 1));
        }), "mobile product cards use a single full-width vertical list");
        const paths = home.getByTestId("decision-entry").locator("[data-lab-path-grid]");
        assert.equal(await paths.evaluate(grid => getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length), 2, "two visible columns on mobile");
      } else await assertIronComposition(home, 1);
    }
    await capture(customer, "homepage-public-mobile.png");
  } finally {
    await customer.setViewportSize(initialViewport ?? { width: 1280, height: 720 });
  }

  await editor.goto(base + adminPath);
  await editor.waitForURL(url => url.pathname === "/admin/catalog");
  // Back before the debounce runs must preserve text even after the old route is reloaded.
  await page.goto(base + "/admin/catalog");
  await visible(page.getByRole("link", { name: "მთავარი გვერდი", exact: true })).click();
  await page.waitForURL(url => url.pathname === adminPath);
  const recoveryTitle = "უკან დაბრუნებისას შენარჩუნებული მონახაზი";
  await visible(page.getByLabel(introTitleLabel)).fill(recoveryTitle);
  await page.goBack();
  await page.waitForURL(url => url.pathname === "/admin/catalog");
  await page.reload();
  await visible(page.getByRole("link", { name: "მთავარი გვერდი", exact: true })).click();
  await visible(page.getByTestId("home-recovery")).waitFor();
  assert.ok((await visible(page.getByTestId("home-recovery")).innerText()).includes(recoveryTitle));
  await visible(page.getByRole("button", { name: "ადგილობრივი მონახაზის აღდგენა", exact: true })).click();
  await visible(page.getByTestId("home-save-state").filter({ hasText: "მონახაზი შენახულია" })).waitFor();
  assert.equal(await visible(page.getByLabel(introTitleLabel)).inputValue(), recoveryTitle);

  await visible(page.getByRole("radio", { name: /არჩევანში დახმარება/ })).check();
  const manualIron = initialIron.slice(0, -1);
  if (lab) {
    const settings = visible(page.getByTestId("home-iron-settings"));
    await settings.getByLabel("რკინა ციფრებში — შერჩევა").selectOption("manual");
    await settings.locator('[data-iron-selected="' + initialIron.at(-1) + '"]').getByRole("button", { name: "ამოღება" }).click();
    assert.equal(await settings.locator("[data-iron-selected]").count(), manualIron.length);
  } else {
    assert.equal(await page.getByTestId("home-iron-settings").count(), 0);
  }
  // The allowed maximum, without spaces, exercises wrapping as well as draft persistence.
  const title = "სატესტომთავარიგვერდი".repeat(6).slice(0, 100);
  assert.equal(title.length, 100);
  await visible(page.getByLabel(introTitleLabel)).fill(title);
  await visible(page.getByTestId("home-save-state").filter({ hasText: "მონახაზი შენახულია" })).waitFor();
  await page.reload();
  assert.equal(await visible(page.getByLabel(introTitleLabel)).inputValue(), title, "autosave survives reload");
  await capture(page, "homepage-editor-desktop.png");
  if (process.env.HOMEPAGE_QA_DIR) {
    const editorViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, "homepage-editor-mobile.png");
    await page.setViewportSize(editorViewport ?? { width: 1280, height: 720 });
  }
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "catalog", "autosave does not publish");
  assert.ok(!(await home.innerText()).includes(title));
  if (lab) assert.deepEqual(await ironIds(home), initialIron, "draft iron selection is not public");
  // The preview action must wait for an upload response and then save its photo path.
  const uploadName = "homepage-upload-race.png";
  let releaseUpload;
  const uploadGate = new Promise(resolve => { releaseUpload = resolve; });
  const isUpload = request => request.method() === "POST" && request.postDataBuffer()?.includes(Buffer.from(uploadName));
  const holdUpload = async route => { if (isUpload(route.request())) await uploadGate; await route.continue(); };
  await page.route("**/admin/homepage**", holdUpload);
  const uploadRequest = page.waitForRequest(isUpload);
  try {
    const photo = await sharp({ create: { width: 48, height: 32, channels: 3, background: "#d5e6d2" } }).png().toBuffer();
    await visible(page.getByLabel("ფოტო მედიათეკიდან · ატვირთვა", { exact: true })).setInputFiles({ name: uploadName, mimeType: "image/png", buffer: photo });
    await uploadRequest;
    await visible(page.getByTestId("home-upload-state")).waitFor();
    await visible(page.getByRole("button", { name: "შენახვა და წინასწარი ნახვა" })).click();
    assert.equal(new URL(page.url()).pathname, adminPath, "preview waits for the pending photo");
  } finally { releaseUpload(); }
  await page.waitForURL(url => url.pathname === adminPath + "/preview");
  await page.unroute("**/admin/homepage**", holdUpload);
  const preview = visible(page.getByTestId("homepage-preview"));
  const previewHome = visible(preview.locator("[data-home-preset]"));
  const savedTitle = root => lab ? visible(root.getByTestId("lab-editorial-title")) : visible(root.getByRole("heading", { level: 1 }));
  const savedOfferTitle = root => lab ? visible(root.locator("#home-offer-title")) : visible(root.getByRole("heading", { level: 1 }));
  assert.equal(await savedTitle(preview).innerText(), title);
  assert.ok(await visible(preview.locator('img[src*="homepage"]')).count(), "uploaded photo is in the saved preview");
  await assertHomeGuardrails(previewHome, "guide desktop preview");
  if (lab) assert.deepEqual(await ironIds(previewHome), manualIron, "preview shows saved iron selection");
  await capture(page, "homepage-preview-desktop.png");
  await visible(page.getByRole("link", { name: "მობილური", exact: true })).click();
  await page.waitForURL(url => url.searchParams.get("screen") === "mobile");
  assert.equal(Math.round((await preview.boundingBox()).width), 390);
  await assertHomeGuardrails(previewHome, "guide mobile preview");
  if (lab) assert.deepEqual(await ironIds(previewHome), manualIron, "mobile preview uses the same iron selection");
  const mobilePreviewMetrics = await homePresentationMetrics(previewHome);
  await capture(page, "homepage-preview-mobile.png");
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "catalog");
  assert.ok(!(await home.innerText()).includes(title));
  await visible(page.getByRole("button", { name: "ახლავე გამოქვეყნება" })).click();
  await page.waitForURL(url => url.searchParams.get("done") === "publish");
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "guide");
  assert.equal(await savedTitle(home).innerText(), title);
  await assertHomeGuardrails(home, "published guide");
  await assertShell(customer, "home");
  if (lab) assert.deepEqual(await ironIds(home), manualIron, "publishing activates only the selected iron cards");
  const customerViewport = customer.viewportSize();
  try {
    await customer.setViewportSize({ width: 390, height: 844 });
    await assertHomeGuardrails(home, "published guide at 390px");
    assert.deepEqual(await homePresentationMetrics(home), mobilePreviewMetrics,
      "390px public homepage matches mobile preview typography and product-grid columns");
  } finally {
    await customer.setViewportSize(customerViewport ?? { width: 1280, height: 720 });
  }

  await visible(page.getByRole("radio", { name: lab ? /შეთავაზებაზე აქცენტი/ : /შეთავაზება პირველ რიგში/ })).check();
  await visible(page.getByRole("button", { name: "შენახვა და წინასწარი ნახვა" })).click();
  await page.waitForURL(url => url.pathname === adminPath + "/preview");
  const offerTitle = await savedOfferTitle(preview).innerText();
  assert.notEqual(offerTitle, title);
  await assertHomeGuardrails(previewHome, "offer preview");
  await visible(page.locator("summary").filter({ hasText: "გამოქვეყნების დაგეგმვა" })).click();
  const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16);
  await visible(page.locator('input[name="start"]')).fill(future);
  await visible(page.getByRole("button", { name: "დაგეგმვა", exact: true })).click();
  await page.waitForURL(url => url.searchParams.get("done") === "schedule");
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "guide");
  await visible(page.getByRole("button", { name: "განრიგის გაუქმება" })).click();
  await page.waitForURL(url => url.searchParams.get("done") === "cancel");
  await visible(page.getByRole("link", { name: "შენახული ვერსიის ნახვა" })).click();
  await visible(page.getByRole("button", { name: "ახლავე გამოქვეყნება" })).click();
  await page.waitForURL(url => url.searchParams.get("done") === "publish");
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "offer");
  assert.equal(await savedOfferTitle(home).innerText(), offerTitle);
  await assertHomeGuardrails(home, "published offer");
  await assertShell(customer, "home");

  // Two administrators retain their own visible text; a stale save never overwrites the current draft.
  const stale = await page.context().newPage();
  await stale.goto(base + adminPath);
  await visible(stale.getByLabel(introTitleLabel)).waitFor();
  const latestTitle = "მონახაზის უახლესი ცვლილება";
  const staleTitle = "სხვა ფანჯრის შეუნახავი ტექსტი";
  await visible(page.getByLabel(introTitleLabel)).fill(latestTitle);
  await visible(page.getByTestId("home-save-state").filter({ hasText: "მონახაზი შენახულია" })).waitFor();
  await visible(stale.getByLabel(introTitleLabel)).fill(staleTitle);
  await visible(stale.getByTestId("home-save-state").filter({ hasText: "ვერსიები ერთმანეთს არ ემთხვევა" })).waitFor();
  assert.equal(await visible(stale.getByLabel(introTitleLabel)).inputValue(), staleTitle, "conflict retains local text");
  stale.once("dialog", dialog => dialog.accept());
  await stale.reload();
  await visible(stale.getByTestId("home-recovery-newer")).waitFor();
  assert.equal(await visible(stale.getByLabel(introTitleLabel)).inputValue(), latestTitle, "newer server draft is not replaced by recovery");
  assert.ok((await visible(stale.getByTestId("home-recovery")).innerText()).includes(staleTitle), "stale text survives reload for explicit review");
  assert.ok(await visible(stale.getByLabel(introTitleLabel)).isDisabled(), "recovery choice precedes editing");
  await visible(stale.getByRole("button", { name: "სერვერზე შენახულით გაგრძელება", exact: true })).click();
  await stale.close();
  await page.reload();
  assert.equal(await visible(page.getByLabel(introTitleLabel)).inputValue(), latestTitle);

  // Searchable manual collection shows its actual eligible selection and stays private until publish.
  await visible(page.getByRole("button", { name: "სეზონური შერჩევა", exact: true })).click();
  await visible(page.getByLabel("სეზონური შერჩევა · ჩართვა")).check();
  await visible(page.getByLabel("ძებნა · პროდუქტის დამატება")).fill("at-8425");
  await visible(page.getByRole("button").filter({ hasText: "at-8425" })).click();
  assert.match(await visible(page.getByTestId("seasonal-result")).innerText(), /ახლა გამოჩნდება 1 პროდუქტი/);
  await visible(page.getByTestId("home-save-state").filter({ hasText: "მონახაზი შენახულია" })).waitFor();

  const seasonalReason = "სეზონური სამუშაო ბაღში";
  const clock = Date.now();
  const wallTime = offset => new Date(clock + 4 * 3600000 + offset).toISOString().slice(0, 16);
  await visible(page.getByRole("textbox", {name: /^მოკლე ტექსტი/})).fill(seasonalReason);
  await visible(page.getByLabel("სეზონის დაწყება · თბილისი")).fill(wallTime(-86400000));
  await visible(page.getByLabel("სეზონის დასრულება · თბილისი")).fill(wallTime(86400000));
  await visible(page.getByRole("button", { name: "შენახვა და წინასწარი ნახვა" })).click();
  await page.waitForURL(url => url.pathname === adminPath + "/preview");
  await visible(preview.locator('[data-home-block="seasonal"] [data-badge="seasonal"]')).waitFor();
  await customer.reload();
  assert.equal(await home.locator('[data-badge="seasonal"]').count(), 0);
  await visible(page.getByRole("button", { name: "ახლავე გამოქვეყნება" })).click();
  await page.waitForURL(url => url.searchParams.get("done") === "publish");
  await customer.reload();
  await visible(home.locator('[data-home-block="seasonal"] [data-badge="seasonal"]')).waitFor();
  await customer.goto(base + "/p/mini-motobloki-agri-ag-3600b");
  await visible(customer.locator('article header [data-badge="seasonal"]').getByText(seasonalReason)).waitFor();
  await customer.goto(base);
  // Restoring a release is another private draft change, not an immediate public rollback.
  await visible(page.getByRole("link", { name: "ცვლილებების ისტორია" })).click();
  await page.waitForURL(url => url.pathname === adminPath + "/history");
  const initialVersion = visible(page.getByTestId("home-history-entry").filter({ hasText: "საწყისი ვერსია" }));
  await initialVersion.getByRole("button", { name: "მონახაზში აღდგენა" }).click();
  await page.waitForURL(url => url.searchParams.get("done") === "restore");
  assert.ok(await visible(page.getByRole("radio", { name: lab ? /კატალოგზე აქცენტი/ : /კატალოგი პირველ რიგში/ })).isChecked());
  await customer.reload();
  assert.equal(await home.getAttribute("data-home-preset"), "offer", "history restore stays private");
  await visible(page.getByRole("link", { name: "ცვლილებების ისტორია" })).click();
  await visible(page.getByTestId("home-history-entry").filter({ hasText: "აღდგენამდე არსებული მონახაზი" })).waitFor();
  console.log("Homepage verified: private autosave, Back/reload recovery, stale recovery safety, upload/preview ordering, manual collection, restore checkpoint, composition guardrails, maximum-length copy, mobile preview parity and releases.");
}
