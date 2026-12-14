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
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);
    assert.equal(await form.evaluate(el=>[...el.querySelectorAll("button,label,fieldset")].filter(x=>x.scrollWidth>x.clientWidth+1).length),0);
    if ([1366,390,320].includes(width)) await capture("guide-"+width);
    console.log("layout",width,height);
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("heading",{level:1,name:"მიწის დამუშავება",exact:true}).waitFor();
  await form.getByRole("button",{name:"სამუშაო სიგანე უკვე ვიცი"}).click();
  await field("width").fill("-30");
  assert.ok(await submit.isDisabled());
  await field("width").fill("70");
  await form.getByRole("button",{name:"რიგებს შორის მანძილით გამოთვლა"}).click();
  await field("spacing").fill("90");
  assert.ok(await submit.isDisabled());
  await field("margin").fill("45");
  assert.ok(await submit.isDisabled());
  await field("margin").fill("10");
  await form.getByText("70 სმ",{exact:true}).waitFor();
  await field("depth").fill("20");
  await field("budget").fill("1500");
  await form.getByLabel("პირველად ვამუშავებ").check();
  await form.getByText(/რომელი გუთანი/).waitFor();
  const predicted=Number((await submit.innerText()).match(/\d+/)[0]);
  assert.equal(predicted,4);
  await submit.click();
  await page.waitForURL("**/choose/soil?**#task-products");
  const compare=results.getByText("ამ 3 მოდელის შედარება");
  await compare.waitFor();
  assert.equal(await results.getByRole("article").count(),predicted);
  assert.ok((await results.innerText()).includes("60 სმ"));
  assert.equal(await results.locator('[data-product-card="at-7172"]').count(),0);
  await results.getByRole("article").first().locator("img").evaluate(img=>img.decode());
  await capture("shortlist");
  const target=page.url();
  await results.getByText(/220 ₾-ით იაფი · 18 სმ-ით ვიწრო · 14 კგ-ით მსუბუქი/).waitFor();
  await results.getByText(/250 ₾-ით იაფი · 18 სმ-ით ვიწრო · 10 კგ-ით მსუბუქი/).waitFor();
  await results.getByText(/მიწას პირველად ამუშავებ/).waitFor();
  for (const width of [320,390,768,1024,1366,390]) {
    await page.setViewportSize({width,height:900});
    await results.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"result overflow "+width);
    if ([320,390,1366].includes(width)) await capture("matches-"+width);
  }
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  await results.getByRole("button",{name:"ბმულის კოპირება"}).click();
  await results.getByText("ბმული დაკოპირებულია").waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),target);
  console.log("matches",predicted, "results top",await results.evaluate(e=>e.getBoundingClientRect().y));
  await compare.click();
  await page.waitForURL("**/compare?ids=*");
  assert.equal(new URL(page.url()).searchParams.get("ids"),"at-8763,at-8773,at-8777");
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
  assert.equal(await field("spacing").inputValue(),"90");
  assert.equal(await field("margin").inputValue(),"10");
  await results.getByText("პირობების შეცვლა").click();
  await field("budget").fill("100");
  await submit.click();
  await results.getByText("ამ პირობებით მოდელი ვერ მოიძებნა").waitFor();
  await results.getByText(/ბიუჯეტი 550/).click();
  await results.getByRole("heading",{name:"1 მოდელი ამ მონაცემებით"}).waitFor();
  assert.equal(await results.getByRole("article").count(),1);
  assert.equal(await field("budget").inputValue(),"550");
  assert.equal(await field("spacing").inputValue(),"90");
  assert.equal(await field("margin").inputValue(),"10");
  await form.getByLabel("ღია ნაკვეთზე").check();
  assert.equal(await field("width").inputValue(),"");
  await field("width").fill("100");
  await field("budget").fill("1500");
  await field("span").fill("18");
  await submit.click();
  await results.getByText(/სიგანე მინ. 100/).waitFor();
  const passEstimates=results.getByText("დაახლოებით 13 გავლა",{exact:true});
  await passEstimates.first().waitFor();
  assert.equal(await passEstimates.count(),1,"first tillage keeps only the comparable model under this cap");
  assert.equal(await results.locator('a[href^="/compare?ids="]').count(),0,"do not silently add weaker models to compare");
  await form.getByLabel("დამუშავებული",{exact:true}).check();
  await submit.click();
  await page.waitForURL(url=>url.searchParams.get("soil")==="worked");
  await passEstimates.nth(1).waitFor();
  assert.equal(await passEstimates.count(),2,"both 140 cm recommendations cover an 18 m worked field in 13 passes");
  await results.getByText(/როგორ ითვლება გავლების/).click();
  await results.getByText("15 გავლა",{exact:true}).waitFor();
  assert.ok(!new URL(page.url()).searchParams.has("margin"));
  await capture("open");
  await form.getByRole("button",{name:"გასუფთავება"}).click();
  assert.equal(await field("spacing").inputValue(),"");
  assert.equal(await field("depth").inputValue(),"");
  await page.waitForURL(base+"/choose/soil#plot-guide");
  await page.getByRole("link",{name:/ყველა მოტობლოკი/}).click();
  await results.getByRole("heading",{name:"ყველა მოტობლოკი"}).waitFor();
  await open("/choose/soil?plot=rows&width=70&soil=worked&depth=20&budget=1500#task-products");
  await compare.waitFor();
  assert.equal(await field("width").inputValue(),"70");
  assert.ok(await results.evaluate(el=>el.getBoundingClientRect().top < innerHeight),"shared link should open at results");
  await capture("legacy");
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
