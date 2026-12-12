// Smoke-test a local production build with the sample catalogue, without mutating store data.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://127.0.0.1:3000";
assert.ok(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args:["--no-sandbox"]});
try {
  const page = await browser.newPage({ reducedMotion: "reduce", hasTouch: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(base, { waitUntil:"networkidle", timeout:45000 });
  const dialog = page.getByRole("dialog");
  const trigger = page.getByTestId("catalog-trigger");
  const categories = dialog.getByRole("navigation",{name:"ყველა კატეგორია",exact:true});
  const help = dialog.getByRole("link",{name:"სრული კატალოგი"});
  const capture = async label => {
    if (process.env.CATALOG_QA_DIR) await page.screenshot({path:process.env.CATALOG_QA_DIR+"/"+label+".jpg",quality:86});
  };
  const check = async () => {
    const issues = await dialog.evaluate(d => {
      const rect = d.getBoundingClientRect();
      const result = [];
      if (rect.bottom > innerHeight + 1 || rect.top < -1 || rect.width > innerWidth + 1) result.push("viewport");
      for (const node of [d,...d.querySelectorAll("div,section,nav,button")]) {
        if (!node.clientWidth) continue;
        const style = getComputedStyle(node);
        if (node.scrollWidth>node.clientWidth+2) result.push("width "+node.className);
        if (node.scrollHeight>node.clientHeight+2 && style.overflowY==="hidden") result.push("height "+node.className);
      }
      return result;
    });
    assert.deepEqual(issues,[]);
  };
  const reachable = async el => {
    await el.scrollIntoViewIfNeeded();
    assert.ok(await el.evaluate(node=>{
      const b=node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }),"target clipped: "+await el.innerText());
  };
  for (const [width,height] of [[1366,768],[1864,949],[1024,600],[844,390],[768,1024],[320,568],[360,640],[390,844],[430,932]]) {
    await page.setViewportSize({width,height});
    await trigger.click();
    await dialog.waitFor();
    await check();
    const last = categories.getByRole("button").last();
    await reachable(last);
    const y = await last.evaluate(el=>el.getBoundingClientRect().top);
    await last.click();
    const workshop = dialog.getByRole("navigation",{name:"სახელოსნო და მშენებლობა",exact:true});
    await workshop.waitFor();
    await check();
    if ([1366,390,844].includes(width)) await capture("dialog-"+width);
    await reachable(workshop.getByRole("link").last());
    await reachable(help);
    if (width<1024) {
      await dialog.getByRole("button",{name:"ყველა კატეგორია",exact:true}).click();
      assert.ok(Math.abs(await last.evaluate(el=>el.getBoundingClientRect().top)-y)<3,"restore mobile list");
    } else {
      await reachable(last);
      await reachable(dialog.getByRole("link",{name:"ყველა პროდუქტი",exact:true}));
    }
    for (const view of ["work","equipment"]) {
      await dialog.getByTestId("mega-tab-"+view).click();
      await check();
      await reachable(help);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"detached"});
    assert.ok(await trigger.evaluate(el=>el===document.activeElement));
    console.log("menu",width,height);
  }
  for (const path of ["/","/catalog/agri-machinery/motoblock"]) {
    if(path!=="/") await page.goto(base+path,{waitUntil:"networkidle",timeout:40000});
    for(const width of [320,390,430,540,768,1366]) {
      await page.setViewportSize({width,height:844});
      const cards=page.locator("main [data-product-card], main [data-agrotrade-product]");
      if(path==="/" && !await cards.count()) continue;
      const [one,two]=await cards.evaluateAll(nodes=>nodes.slice(0,2).map(node=>{
        const box=node.getBoundingClientRect();
        return [box.x,box.top,box.width,box.height,node.firstElementChild.firstElementChild.offsetHeight];
      }));
      console.log(path,width,one.map(Math.round));
      if(width<=540){
        assert.ok(one[2]>=width*.8 && two[1]>=one[1]+one[3]-1);
        assert.ok(one[4]<=one[2]*.7);
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(width===390){
        await cards.first().evaluate(el=>el.scrollIntoView({block:"start"}));
        await cards.first().locator("img").evaluateAll(list => Promise.all(list.map(i=>i.decode())));
        await capture(path==="/"?"home-card":"list-card");
      }
    }
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
