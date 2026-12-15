import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export async function testValiko(page, base) {
  const section = page.locator("#valiko:visible");
  const video = section.locator("video");
  const cards = section.locator('button[aria-haspopup="dialog"]');
  const seen = [];
  let questions = 0;
  page.on("request", req => { if (req.url().endsWith("/api/storefront/valiko")) questions++; });
  page.on("request", request => {
    if (/\/valiko\/v1\//.test(request.url())) seen.push(request.url());
  });

  for (const width of [320, 390, 768, 1440]) {
    seen.length = 0;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base);
    await section.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const img = document.querySelector("#valiko picture img");
      return img?.complete && img.naturalWidth > 0;
    });
    const geometry = await section.evaluate(el => {
      const img = el.querySelector("picture img");
      const shelf = el.querySelector("ul");
      const previous = el.previousElementSibling;
      return {
        image: img.currentSrc, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        shelfScroll: shelf.scrollWidth - shelf.clientWidth, aspect: img.clientWidth / img.clientHeight,
        cover: (() => { const p = shelf.querySelector("button img"); return p.clientWidth / p.clientHeight; })(),
        afterPaths: !!previous?.querySelector('[data-testid="decision-entry"]'),
        beforeIron: el.nextElementSibling?.getAttribute("data-testid") === "iron-in-numbers",
        afterIron: !!(el.parentElement?.querySelector("[data-testid=iron-in-numbers]")?.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
    assert.ok(geometry.overflow <= 1, "homepage fits " + width);
    const last = page.locator('[data-valiko="home"]:visible');
    if (process.env.STOREFRONT_PRESENTATION === "rodo") {
      await last.waitFor();
      assert.ok(await last.evaluate(el => !el.nextElementSibling && !["fixed","sticky"].includes(getComputedStyle(el).position)));
      assert.ok(await last.getByText("ერთი გამახსენე, რისთვის შემოვედით მაღაზიაში?", {exact:true}).isVisible());
      assert.equal(await last.getByTestId("valiko-mic").count(), 1);
    } else assert.equal(await last.count(), 0);
    if (process.env.STOREFRONT_PRESENTATION === "rodo") assert.ok(geometry.afterIron, "RODO Valiko follows iron and product collections");
    else assert.ok(geometry.afterPaths && geometry.beforeIron, "Lab Valiko appears between paths and iron");
    const mobile = width < 768;
    assert.ok(geometry.image.endsWith(mobile ? "office-mobile.webp" : "office-desktop.webp"));
    assert.ok(Math.abs(geometry.aspect - (mobile ? 1 : 1672 / 941)) < .025);
    assert.equal(geometry.shelfScroll > 1, mobile);
    if (process.env.STOREFRONT_PRESENTATION === "rodo") assert.ok(Math.abs(geometry.cover - 4/3) < .04, "only the RODO poster has a 4:3 ratio");
    const profile = section.getByRole("link", { name: "ვალიკოს გვერდზე გადასვლა" });
    if (process.env.STOREFRONT_PRESENTATION === "rodo") {
      assert.equal(await profile.getAttribute("href"), "/valiko");
      assert.ok((await profile.boundingBox()).height >= 44);
    } else {
      assert.equal(await profile.count(), 0);
    }
    assert.equal(await cards.count(), 3);
    if (process.env.STOREFRONT_PRESENTATION === "rodo") {
      assert.deepEqual(await cards.locator("img").evaluateAll(images => images.map(img => new URL(img.src).pathname)), [
        "/rodo/v3/valiko-cover.webp", "/rodo/v3/goga-cover.webp", "/rodo/v3/nino-cover.webp",
      ], "RODO uses the three approved covers in film order");
      assert.deepEqual(await cards.evaluateAll(buttons => buttons.map(b => b.getAttribute("aria-label"))), [
        "რომელი მოტობლოკი გჭირდება სინამდვილეში? — ვიდეოს ნახვა",
        "რას გეტყვის ფერმერი, სანამ ტექნიკას იყიდი — ვიდეოს ნახვა",
        "ყველა ნაკვეთს ერთი პასუხი არ აქვს — ვიდეოს ნახვა",
      ]);
    }
    assert.equal(await video.count(), 0);
    assert.ok(!seen.some(url => /\.(webm|mp4)$/.test(url)), "no media bodies before play");
    assert.ok(!seen.some(url => url.endsWith(mobile ? "office-desktop.webp" : "office-mobile.webp")), "loads just one crop");
    if (process.env.HOMEPAGE_QA_DIR && (width === 390 || width === 1440)) {
      await mkdir(process.env.HOMEPAGE_QA_DIR, { recursive: true });
      await section.screenshot({ path: join(process.env.HOMEPAGE_QA_DIR, "valiko-" + width + ".png") });
    }
  }

  async function playing(format) {
    await page.waitForFunction(ext => {
      const v = document.querySelector("dialog[open] video");
      return v && v.currentSrc.endsWith(ext) && !v.paused && v.currentTime > 0;
    }, format);
    assert.equal(await video.evaluate(v => v.controls && v.hasAttribute("playsinline") && !v.muted), true);
  }
  await cards.first().focus();
  await page.keyboard.press("Enter");
  await playing("valiko.webm");
  await video.evaluate(v => { v.pause(); v.currentTime = 2; });
  await page.waitForFunction(() => {
    const v = document.querySelector("dialog[open] video");
    return v && v.paused && !v.seeking && v.currentTime >= 2;
  });
  // A decode failure after playback has begun does not advance native <source> selection.
  await video.evaluate(v => v.dispatchEvent(new Event("error")));
  await section.getByRole("button", { name: "MP4-ით ნახვა" }).click();
  await playing("valiko.mp4");
  await page.keyboard.press("Escape");
  assert.equal(await video.count(), 0);
  assert.ok(await cards.first().evaluate(el => el === document.activeElement));

  await page.route("**/goga.webm", route => route.abort());
  await cards.nth(1).click();
  await playing("goga.mp4");
  await section.getByRole("button", { name: "დახურვა" }).click();

  await page.route("**/nino.webm", route => route.abort());
  await page.route("**/nino.mp4", route => route.abort());
  await cards.nth(2).click();
  await section.getByRole("alert").getByText("ვიდეო ვერ ჩაირთო. სცადე მოგვიანებით.").waitFor();
  assert.equal(await section.getByRole("button", { name: "MP4-ით ნახვა" }).count(), 0);
  await page.keyboard.press("Escape");

  await page.unroute("**/nino.webm");
  await page.unroute("**/nino.mp4");
  await cards.nth(2).click();
  await playing("nino.webm");
  await page.keyboard.press("Escape");

  for (const film of ["valiko", "goga", "nino"]) {
    for (const ext of ["mp4", "webm"]) {
      const response = await page.request.get(base + "/valiko/v1/" + film + "." + ext, { headers: { Range: "bytes=0-31" } });
      assert.equal(response.status(), 206);
      assert.equal(response.headers()["content-type"], "video/" + ext);
      assert.match(response.headers()["content-range"], /^bytes 0-31\/\d+$/);
      assert.match(response.headers()["cache-control"], /public/);
      assert.doesNotMatch(response.headers()["content-disposition"] ?? "", /attachment/i);
      assert.equal((await response.body()).length, 32);
    }
  }

  if (process.env.STOREFRONT_PRESENTATION === "rodo") {
    const responseFor = metric => page.waitForResponse(response =>
      response.url().endsWith("/api/storefront/decision-events") && response.request().headers()["x-decision-event"] === metric);
    const profile = section.getByRole("link", { name: "ვალიკოს გვერდზე გადასვლა" });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await Promise.all([
      page.waitForRequest(request => request.url().endsWith("/api/storefront/decision-events") &&
        request.headers()["x-decision-event"] === "valiko_profile_open"),
      profile.click(),
    ]);
    await page.waitForURL(base + "/valiko");
    const story = page.locator('#about:visible details[data-story]');
    assert.equal(await story.getAttribute("open"), null);
    const [expand] = await Promise.all([responseFor("valiko_story_open"), story.locator("summary").click()]);
    assert.equal(expand.status(), 204);
    assert.ok(await story.getByText("და ვინც ვალიკოს იცნობს, იცის, რომ დაურეკავს.").isVisible());
    await story.locator("summary").press("Enter");
    assert.equal(await story.getAttribute("open"), null);
    const photos = page.locator('#rodo-photos:visible figure img');
    assert.deepEqual(await photos.evaluateAll(images => images.map(image => image.getAttribute("src").split("/").pop())),
      ["kakheti-sunset.webp", "racha-forest.webp", "guria-workshop.webp"]);
    const canonical = await page.locator('head link[rel="canonical"]').getAttribute("href");
    assert.equal(new URL(canonical).pathname, "/valiko");
    const cardUrl = await page.locator('head meta[property="og:image"]').getAttribute("content");
    assert.equal(await page.locator('head meta[property="og:url"]').getAttribute("content"), canonical);
    assert.equal(await page.locator('head meta[name="twitter:image"]').getAttribute("content"), cardUrl);
    const card = await page.request.get(base + new URL(cardUrl).pathname);
    assert.equal(card.status(), 200);
    assert.match(card.headers()["content-type"], /^image\/jpeg/);
    const actions = page.locator("article:visible details").filter({ has: page.locator("summary", { hasText: /^გაზიარება$/ }) });
    await actions.locator("summary").click();
    for (const [network, param] of [["Facebook", "u"], ["WhatsApp", "text"], ["Telegram", "url"]]) {
      const shareUrl = new URL(await actions.getByRole("link", { name: network + "-ზე გაზიარება" }).getAttribute("href"));
      assert.equal(shareUrl.searchParams.get(param), canonical);
    }
    assert.ok(await actions.getByRole("button", { name: "ბმულის კოპირება" }).isVisible());
    assert.equal(questions, 0, "no requests on page view or film playback");
    await page.setViewportSize({width:360,height:820});
    await page.goto(base);
    const home = page.locator('[data-valiko="home"]:visible');
    const input = home.getByRole("textbox");
    await input.fill("ვენახი მაქვს, რიგებს შორის 2 მეტრია");
    await input.press("Enter");
    await home.getByText("ვენახში ბორბლების სიგანესაც შევამოწმებდი.").waitFor();
    assert.equal(questions, 1);
    assert.equal(await home.getByRole("link").count(),1);
    assert.equal(new URL(page.url()).search, "");
    const cat = JSON.parse(await readFile(new URL("../data/catalog.json",import.meta.url),"utf8"));
    const machine = cat.products.find(p => p.visible && p.product_type === "MOTOBLOCK");
    await page.goto(base + "/p/" + machine.slug);
    const product = page.locator('[data-valiko="product"]:visible');
    await product.getByText(/რიგის ბოლოში მოსაბრუნებლად/).waitFor();
    assert.equal(questions, 1);
    await product.getByRole("textbox").fill("რატომ მეკითხები?");
    await product.getByRole("textbox").press("Enter");
    await product.getByText("რიგის ბოლოს მოსაბრუნებელი ადგილიც მნიშვნელოვანია.").waitFor();
    assert.equal(questions, 2);
    await product.getByRole("button",{name:"საუბრის გასუფთავება"}).click();
    await product.getByText(/გადატანა|ადგილზე დატოვებ/).first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
    await page.goto(base);
    async function askValiko(text) {
      await input.fill(text);
      await input.press("Enter");
      await home.getByRole("button", { name: "გაგრძელება", exact: true }).waitFor();
    }
    await askValiko("ტრაქტორივით როა პატარა ის მინდოდა");
    await home.getByText(/ალბათ მოტობლოკს გულისხმობ/).waitFor();
    await home.getByRole("link", { name: /მოტობლოკები/ }).waitFor();
    await askValiko("არა კაცო, ზედ რო ჯდები, იმას ვამბობ.");
    await home.getByText(/ააა, მივხვდი/).waitFor();
    const options = home.getByRole("group", { name:"ტექნიკის ტიპები" });
    const figures = options.getByRole("button");
    assert.deepEqual(await figures.allTextContents(), ["მინიტრაქტორი","კვადროციკლი","დასაჯდომი სათიბი"]);
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:900});
      const positions = await figures.evaluateAll(buttons => buttons.map(b=>b.getBoundingClientRect().x));
      assert.ok(positions[0]<positions[1] && positions[1]<positions[2]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
      if (process.env.HOMEPAGE_QA_DIR && [390,1440].includes(width)) {
        await home.screenshot({path:join(process.env.HOMEPAGE_QA_DIR, "valiko-choices-"+width+".png")});
      }
    }
    assert.doesNotMatch(await home.innerText(),/ბიჭო|ძმაო|გასაგებია|₾|კალათაში/);
    await askValiko("აი, შუაში როა, ეგ!");
    await home.getByText("ჰო, ეს კვადროციკლია.",{exact:true}).waitFor();
    assert.ok((await home.getByRole("link",{name:/კვადროციკლები/}).getAttribute("href")).endsWith("/atv"));
    assert.equal(new URL(page.url()).search, "");
    await home.getByRole("button",{name:"საუბრის გასუფთავება"}).click();
    await home.getByText("ერთი გამახსენე, რისთვის შემოვედით მაღაზიაში?").waitFor();
    assert.equal(await home.getByRole("group").count(),0);
    assert.deepEqual(pageErrors, []);
  }
}
