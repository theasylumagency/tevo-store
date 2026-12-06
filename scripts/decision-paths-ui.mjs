import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const visible=locator=>locator.filter({visible:true}).first();
export async function testDecisionPaths({browser,base,productUrl}) {
  const catalog=JSON.parse(await readFile(new URL("../data/catalog.json",import.meta.url),"utf8"));
  const expected=catalog.products.filter(p=>p.visible&&p.product_type==="MOTOBLOCK").map(p=>p.id).sort();
  assert.ok(expected.length);
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  try {
    await page.goto(base);
    const entry=visible(page.getByTestId("decision-entry"));
    await entry.waitFor();
    assert.equal(await page.locator('[data-home-block="guide"]').count(),0);
    if(await entry.getByTestId("home-contact").count())assert.ok(await entry.getByTestId("home-contact").locator('a[href^="tel:"],a[href^="mailto:"]').count());
    await visible(entry.getByTestId("home-work")).click();
    const dialog=visible(page.getByRole("dialog"));
    await dialog.waitFor();
    assert.equal(await dialog.getByTestId("mega-tab-work").getAttribute("aria-pressed"),"true");
    const work=visible(dialog.getByTestId("mega-work"));
    assert.equal(await work.locator('[data-task-id="parts"]').count(),0);
    await visible(work.locator('[data-task-id="soil"]')).click();
    assert.equal(await work.locator('nav[aria-label="სამუშაოები"]').isVisible(),false);
    assert.equal(await work.getByTestId("work-budget").count(),0);
    await visible(work.getByRole("button",{name:"ყველა სამუშაო",exact:true})).click();
    await visible(work.locator('[data-task-id="soil"]')).click();
    await visible(work.getByRole("button",{name:"ტექნიკას ვეძებ",exact:true})).click();
    const group=visible(work.locator('a[href*="/motoblock"]'));
    await group.waitFor();
    assert.match(await group.innerText(),new RegExp(String(expected.length)));
    assert.ok(await work.getByTestId("panel-product").count()>0);
    await work.getByTestId("work-budget").fill("0");
    const filtered=visible(work.locator('a[href*="/motoblock?price_to=0"]'));
    await filtered.waitFor();
    const count=catalog.products.filter(p=>p.visible&&p.product_type==="MOTOBLOCK"&&(p.price.promo??p.price.base)!==null&&(p.price.promo??p.price.base)<=0).length;
    assert.match(await filtered.innerText(),new RegExp(count+" პროდუქტი"));
    await dialog.getByTestId("mega-tab-equipment").click();
    const equipment=visible(dialog.getByTestId("mega-equipment"));
    await equipment.waitFor();
    assert.ok(await equipment.getByTestId("equipment-model").locator("optgroup").count());
    await equipment.getByTestId("equipment-query").fill("no-model-xyz-999");
    assert.equal(await equipment.getByTestId("equipment-model").locator("option").count(),1);
    await equipment.getByTestId("equipment-query").fill("");
    const model=equipment.getByTestId("equipment-model");
    const options = new Set(await model.locator("option").evaluateAll(nodes => nodes.map(n => n.value)));
    const directPart = catalog.products.find(p => p.visible && p.product_type === "TIRE" &&
      p.relations.some(r => r.type === "fits" && options.has(r.product_id)));
    const id = directPart?.relations.find(r => r.type === "fits" && options.has(r.product_id))?.product_id;
    assert.ok(id);
    const response=page.waitForResponse(r=>r.url().includes("/api/storefront/equipment?")&&r.status()===200);
    await model.selectOption(id);
    const result=await (await response).json();
    assert.equal(result.machine.id,id);
    await visible(equipment.getByRole("button",{name:"სხვა მოდელი",exact:true})).waitFor();
    for(const c of result.candidates){
      const card=equipment.locator(`[data-testid="panel-product"][data-product-id="${c.id}"]`);
      await card.waitFor();
      const allowed=c.evidence==="fits"&&c.price!==null&&c.price>0&&["in_stock","low_stock"].includes(c.availability);
      assert.equal(await card.getByTestId("panel-add-to-cart").count(),allowed?1:0);
    }
    await visible(equipment.getByTestId("save-equipment")).click();
    await visible(equipment.getByText("შენახულია ამ ბრაუზერში",{exact:true})).waitFor();
    await dialog.getByTestId("mega-tab-work").click();
    assert.equal(await work.getByTestId("work-budget").inputValue(),"0","work context survives switching views");
    await visible(work.getByRole("button",{name:"ტექნიკა უკვე მაქვს",exact:true})).click();
    assert.equal(await dialog.getByTestId("mega-tab-equipment").getAttribute("aria-pressed"),"true");
    assert.equal(await visible(dialog.getByTestId("equipment-type")).inputValue(),"MOTOBLOCK");
    assert.match(await dialog.getByTestId("mega-equipment").innerText(),/მიწის დამუშავება/);
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.getByTestId("home-work").evaluate(el=>{if(document.activeElement!==el)throw Error("focus not restored");});
    await page.reload();
    await visible(page.getByTestId("home-equipment")).click();
    await visible(page.getByTestId("mega-equipment").getByText("შენახული ტექნიკა",{exact:true})).waitFor();
    assert.ok(await visible(page.getByTestId("mega-equipment")).getByRole("button",{name:result.machine.name,exact:true}).count());
    const measure=await visible(page.getByRole("dialog")).evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
    assert.ok(measure.scroll<=measure.width+1,"mobile dialog has no horizontal overflow");
    await page.keyboard.press("Escape");

    await page.goto(base + "/p/" + directPart.slug);
    await visible(page.locator('article header [data-badge="fits"]').getByText(result.machine.name, {exact:true})).waitFor();
    await page.goto(base);
    await visible(page.getByTestId("home-equipment")).click();
    await visible(page.getByRole("button", {name:"ამოღება: " + result.machine.name, exact:true})).click();
    await page.keyboard.press("Escape");
    await page.goto(base + "/p/" + directPart.slug);
    await visible(page.locator("article h1")).waitFor();
    assert.equal(await page.locator('article:visible header [data-badge="fits"]:visible').count(), 0);

    // Ordinary category navigation and direct links remain available.
    await page.setViewportSize({width:1440,height:900});
    await visible(page.getByTestId("catalog-trigger")).click();
    await visible(page.getByRole("dialog")).waitFor();
    assert.equal(await visible(page.getByTestId("mega-tab-categories")).getAttribute("aria-pressed"),"true");
    const fullCatalog = visible(page.getByRole("dialog")).getByRole("link", { name: "სრული კატალოგი" });
    if (process.env.STOREFRONT_PRESENTATION === "rodo") {
      assert.equal(await fullCatalog.getAttribute("href"), "/#catalog");
      await fullCatalog.click();
      await page.waitForURL(url => url.pathname === "/" && url.hash === "#catalog");
      await visible(page.locator("#catalog")).waitFor();
      assert.equal(await page.getByRole("dialog").count(), 0);
    } else {
      assert.equal(await fullCatalog.getAttribute("href"), "/search");
      await page.keyboard.press("Escape");
    }
    await page.goto(base+"/info/contact");
    await visible(page.getByTestId("public-contact")).waitFor();
    assert.ok(!(await page.locator("main").innerText()).includes("[შესავსებია:"));
    await visible(page.locator('footer a[href="/info/withdrawal-form"]')).click();
    const template = visible(page.locator('main a[download="withdrawal-form.txt"]'));
    await template.waitFor();
    const form = decodeURIComponent((await template.getAttribute("href")).split(",").slice(1).join(","));
    assert.ok(form.includes("ხელმოწერა") && form.includes("შეკვეთის თარიღი"));
    assert.ok(!form.includes("{{") && !form.includes("შეკვეთის ნომერი"));
    await page.goto(base+"/choose/soil");
    const section=visible(page.getByTestId("task-products"));
    await section.locator("[data-product-card]").first().waitFor();
    assert.deepEqual(await section.locator("[data-product-card]").evaluateAll(els=>els.map(el=>el.getAttribute("data-product-card")).sort()),expected);
    const machine=catalog.products.find(p=>p.id===result.machine.id);
    await page.goto(base+"/p/"+machine.slug);
    await visible(page.getByRole("button",{name:"ამ მოდელის ნაწილები",exact:true})).click();
    await visible(page.getByTestId("mega-equipment").getByRole("heading",{name:machine.name,exact:true})).waitFor();
    await page.keyboard.press("Escape");
    await page.goto(base+productUrl);
    await visible(page.getByTestId("product-decision-help").locator('a[href="/choose/soil"]')).waitFor();
    assert.equal((await page.goto(base+"/choose/not-a-task")).status(),404);
    assert.equal((await context.request.get(base+"/api/storefront/equipment?id=missing-fixture-model")).status(),404);
    console.log("Mega panel: mobile work/price scopes, live equipment lookup, local saving, view continuity, focus recovery and existing paths verified.");
  } finally {await context.close();}
}
