// Run against an isolated local AgroTrade preview with the file catalogue. No form submissions.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
assert.ok(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args:["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const visit = path => page.goto(base + path, {waitUntil:"networkidle",timeout:40000});
  const capture = async label => {
    if (process.env.CATALOG_QA_DIR) await page.screenshot({path:process.env.CATALOG_QA_DIR+"/"+label+".jpg",quality:90});
  };
  const paths = page.locator("[data-agro-paths]");
  const search = page.locator("#agrotrade-search");
  const submit = async query => {
    await search.fill(query);
    await search.press("Enter");
  };
  await visit("/");
  await paths.waitFor();
  assert.equal(await paths.locator("a").count(),3);
  assert.ok((await paths.boundingBox()).y < 300);
  await paths.getByText("აირჩიე სამუშაო").click();
  await page.getByTestId("mega-work").waitFor();
  await page.keyboard.press("Escape");
  await paths.getByText("იპოვე ნაწილი").click();
  await page.getByTestId("equipment-model").waitFor();
  await page.keyboard.press("Escape");
  await submit("170F საბურავი");
  await page.getByTestId("equipment-query").waitFor();
  assert.equal(await page.getByTestId("equipment-query").inputValue(),"170F");
  assert.match(await page.getByTestId("equipment-model").textContent(),/170F/);
  await page.keyboard.press("Escape");
  await submit("ეზო მაქვს გასათიბი");
  await page.waitForURL("**/search?**");
  await page.locator('main a[href="/choose/grass"]').first().waitFor();
  await capture("work-results");
  await submit("20 სოტკა მიწა მაქვს გასაფრეზი 1 500 ლარამდე");
  const link = page.locator('main a[href^="/choose/plot#selection"]').first();
  await link.waitFor();
  assert.match(await link.getAttribute("href"), /area=2000/);
  await link.click();
  await page.waitForURL(/\/choose\/plot#selection\?.*budget=1500/);
  await page.setViewportSize({width:1366,height:800});
  await visit("/");
  await capture("wide-home");
  await page.locator("header").getByRole("link",{name:"ნაწილები",exact:true}).click();
  await page.getByTestId("equipment-model").waitFor();
  await page.keyboard.press("Escape");

  await visit("/compare?ids=at-8425,at-8366");
  const region = page.getByRole("region",{name:"პროდუქტების მახასიათებლების შედარება"});
  await region.waitFor();
  for (const width of [320,390,680]) {
    await page.setViewportSize({width,height:844});
    await region.evaluate(el => el.scrollIntoView({block:"start",behavior:"instant"}));
    await capture("pair-"+width);
    const sizes = await region.evaluate(el => ({
      page: document.documentElement.scrollWidth, extra: el.scrollWidth - el.clientWidth,
      cells: Array.from(el.querySelector("tbody tr").querySelectorAll("td")).map(t => t.getBoundingClientRect().toJSON()),
    }));
    assert.ok(sizes.page <= width && sizes.extra <= 1, JSON.stringify(sizes));
    const [a,b] = sizes.cells;
    assert.ok(a.left >= 0 && a.right <= b.left+1 && b.right <= width && a.top===b.top);
  }
  await page.getByRole("checkbox",{name:"მხოლოდ განსხვავებები"}).check();
  assert.ok(await region.locator("tbody tr").count());
  await page.setViewportSize({width:390,height:844});
  await visit("/p/mini-motobloki-agri-ag-3600b");
  const terms = page.locator("[data-agro-terms]");
  await terms.waitFor();
  assert.match(await terms.innerText(), /სატესტო ტარიფი/);
  assert.doesNotMatch(await page.locator("main").innerText(),/მარაგშია|მარაგი დასაზუსტებელია|კალათაში დამატება/);
  await terms.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  await capture("product-terms");
  await terms.getByRole("link",{name:/ვინ აწყობს/}).click();
  const question = page.locator("textarea[name=question]");
  await question.waitFor();
  assert.match(await question.inputValue(), /აწყობილს/);
  assert.ok(await question.isEditable());
  assert.deepEqual(errors,[]);
  console.log("AgroTrade farmer journey OK");
} finally {
  await browser.close();
}
