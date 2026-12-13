// Disposable production build with the sample catalog only.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://127.0.0.1:3174";
assert.ok(["127.0.0.1","localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ?? "/usr/bin/google-chrome",args:["--no-sandbox"]});
try {
  const page = await browser.newPage({reducedMotion:"reduce",hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(9000);
  const capture = async name=>{
    if (process.env.CATALOG_QA_DIR) await page.screenshot({path:process.env.CATALOG_QA_DIR+"/"+name+".jpg",quality:87});
  };
  const open = async path=>page.goto(base+path,{waitUntil:"networkidle",timeout:40000});
  const form = page.locator("#plot-guide:visible");
  const results = page.locator("#task-products:visible");
  const field = key=>form.locator('input[name="'+key+'"]');
  const submit = form.locator('button[type=submit]');
  await open("/choose/soil");
  for (const [width,height] of [[1366,820],[1024,768],[768,1024],[320,568],[390,844],[430,932]]) {
    await page.setViewportSize({width,height});
    await form.waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);
    assert.equal(await form.evaluate(el=>[...el.querySelectorAll("button,label,fieldset")].filter(x=>x.scrollWidth>x.clientWidth+1).length),0);
    if ([1366,390,320].includes(width)) await capture("guide-"+width);
    console.log("layout",width,height);
  }
  await page.setViewportSize({width:390,height:844});
  await field("width").fill("-30");
  assert.ok(await submit.isDisabled());
  await field("width").fill("70");
  await field("depth").fill("20");
  await field("budget").fill("1500");
  await form.getByLabel("პირველად ვამუშავებ").check();
  await form.getByText(/რომელი გუთანი/).waitFor();
  const predicted=Number((await submit.innerText()).match(/\d+/)[0]);
  assert.equal(predicted,4);
  await submit.click();
  await page.waitForURL("**/choose/soil?**#task-products");
  const compare=results.getByText("პირველი სამი მოდელის შედარება");
  await compare.waitFor();
  assert.equal(await results.getByRole("article").count(),predicted);
  assert.ok((await results.innerText()).includes("60 სმ"));
  assert.equal(await results.locator('[data-product-card="at-7172"]').count(),0);
  await results.getByRole("article").first().locator("img").evaluate(img=>img.decode());
  await capture("shortlist");
  const target=page.url();
  console.log("matches",predicted, "results top",await results.evaluate(e=>e.getBoundingClientRect().y));
  await compare.click();
  await page.waitForURL("**/compare?ids=*");
  assert.equal(new URL(page.url()).searchParams.get("ids").split(",").length,3);
  const region=page.getByRole("region",{name:"პროდუქტების მახასიათებლების შედარება"});
  await region.waitFor();
  for (const width of [320,360,390,430]) {
    await page.setViewportSize({width,height:844});
    const box=await region.evaluate(async el=>{
      await document.fonts.ready;
      const first=el.querySelector("thead th");
      const cell=el.querySelector("tbody td");
      el.scrollLeft=el.scrollWidth;
      return {
        pageWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
        regionWidth:el.clientWidth,combined:first.getBoundingClientRect().width+cell.getBoundingClientRect().width,
        tableOffset:el.scrollLeft,pageOffset:window.scrollX,
        lastVisible:el.querySelector("thead th:last-child").getBoundingClientRect().right <= el.getBoundingClientRect().right+1,
      };
    });
    console.log("comparison",width,box.pageWidth,box.scrollWidth,box.regionWidth,box.combined);
    assert.ok(box.scrollWidth<=box.pageWidth+1 && box.pageOffset===0,"only the comparison should scroll");
    assert.ok(box.tableOffset>0 && box.lastVisible,"final comparison column reachable");
    assert.ok(box.combined<=box.regionWidth+1,"a whole product column fits beside the labels");
  }
  await page.setViewportSize({width:390,height:844});
  await page.goBack();
  await page.waitForURL(target);
  await page.reload({waitUntil:"domcontentloaded",timeout:35000});
  await compare.waitFor();
  assert.equal(await field("width").inputValue(),"70");
  await results.getByText("პირობების შეცვლა").click();
  await field("budget").fill("100");
  await submit.click();
  await results.getByText("ამ პირობებით მოდელი ვერ მოიძებნა").waitFor();
  await results.getByText(/ფასის შეზღუდვის მოხსნა/).click();
  await compare.waitFor();
  assert.equal(await field("budget").inputValue(),"");
  await form.getByLabel("ღია ნაკვეთზე").check();
  assert.equal(await field("width").inputValue(),"");
  await field("width").fill("100");
  await submit.click();
  await results.getByText(/სიგანე მინ. 100/).waitFor();
  await form.getByRole("button",{name:"გასუფთავება"}).click();
  assert.equal(await field("width").inputValue(),"");
  assert.equal(await field("depth").inputValue(),"");
  await page.waitForURL(base+"/choose/soil#plot-guide");
  await results.getByRole("heading",{name:"ყველა მოტობლოკი"}).waitFor();
  await page.getByTestId("catalog-trigger").click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"ჩემი ტექნიკა"}).click();
  const models=dialog.getByTestId("equipment-model");
  const options=await models.locator("option").allTextContents();
  assert.equal(options.filter(o=>o.startsWith("მოტობლოკი Buffalo 170F · საწვავის ავზი")).length,2);
  await models.selectOption("at-8816");
  const name="მოტობლოკი Buffalo 170F · საწვავის ავზი 4 ლ";
  await dialog.getByRole("heading",{name}).waitFor();
  await dialog.getByTestId("save-equipment").click();
  await dialog.getByText("შენახულია ამ ბრაუზერში",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await open("/");
  await page.getByRole("heading",{name}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("Plot form, catalog matches, comparison, reload, refinement, saved equipment OK");
} finally { await browser.close(); }
