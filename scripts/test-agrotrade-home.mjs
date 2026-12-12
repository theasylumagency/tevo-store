// Run against a disposable local production build, with the file catalogue.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://127.0.0.1:3000";
assert.ok(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args:["--no-sandbox"]});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(9000);
  const capture = async label => {
    if (process.env.CATALOG_QA_DIR) await page.screenshot({path:process.env.CATALOG_QA_DIR+"/"+label+".jpg",quality:90});
  };
  await page.goto(base,{waitUntil:"networkidle",timeout:50000});
  const cover = page.locator("#catalog a[data-region]");
  const controls = page.locator("#catalog button");
  assert.equal(await cover.getAttribute("data-region"),"kakheti");
  assert.ok(await controls.first().evaluate(el=>el.getBoundingClientRect().top) < await cover.evaluate(el=>el.getBoundingClientRect().top));
  await capture("home");
  const swipe = async (x,y) => cover.evaluate((node,[x,y])=>{
    const fire=(type,left,top)=>{
      const point=new Touch({identifier:0,target:node,clientX:left,clientY:top});
      node.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==="touchstart"?[point]:[],changedTouches:[point]}));
    };
    fire("touchstart",190,350);
    fire("touchend",190+x,350+y);
  },[x,y]);
  await swipe(-85,10);
  await page.locator('#catalog [data-region="samtskhe"]').waitFor();
  await swipe(-65,130);
  assert.equal(await cover.getAttribute("data-region"),"samtskhe");
  await swipe(-85,1);
  await page.locator('#catalog [data-region="kvemo-kartli"]').waitFor();
  await page.locator('#catalog [data-layer="front"][src*="kvemo-kartli"]').waitFor();
  await capture("water");
  await cover.tap();
  await page.waitForURL("**/catalog/spraying-irrigation");
  const header=page.locator('[data-catalog-presentation="agrotrade"] h1');
  assert.equal(await header.innerText(),"შესხურება და მორწყვა");
  assert.equal(await header.evaluate(el=>getComputedStyle(el).color),"rgb(0, 70, 47)");
  await capture("category");
  await page.goto(base,{waitUntil:"networkidle",timeout:40000});
  await page.getByRole("link",{name:"მოდელის არჩევა"}).click();
  const dialog=page.getByRole("dialog");
  const models=dialog.getByTestId("equipment-model");
  await models.selectOption("at-8366");
  await dialog.getByTestId("save-equipment").click();
  await dialog.getByText("შენახულია ამ ბრაუზერში",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await page.reload({waitUntil:"networkidle",timeout:40000});
  const section=page.getByRole("region",{name:"ნაწილების შერჩევა"});
  await section.getByRole("heading",{name:"მოტობლოკი AGRI 170F"}).waitFor();
  assert.equal(await section.locator("details").count(),0);
  await section.getByRole("button",{name:"ნაწილის მოძებნა"}).click();
  await dialog.getByRole("heading",{name:"მოტობლოკი AGRI 170F"}).waitFor();
  await page.keyboard.press("Escape");
  const guide=page.locator("[data-field-guide]");
  await guide.scrollIntoViewIfNeeded();
  await guide.locator("img").evaluate(e=>e.decode());
  await capture("guide");
  const dest=await guide.getAttribute("href");
  await guide.click();
  await page.waitForURL("**"+dest);
  await page.locator("main h1").first().waitFor();
  assert.deepEqual(errors,[]);
  console.log("AgroTrade home, swipe, contrast, model persistence and guide passed",dest);
} finally { await browser.close(); }
