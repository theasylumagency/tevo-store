// Offline: check the published guide as a customer would, with text and browser navigation.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base=process.argv[2]??"http://127.0.0.1:3176";
assert.equal(new URL(base).hostname,"127.0.0.1");
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
const errs=[];
page.on("pageerror",e=>errs.push(e.message));
page.setDefaultTimeout(30000);
const guide=page.locator("#plot-guide:visible");
const panel=guide.getByRole("region",{name:"ნაკვეთის დაზუსტება"});
const output=guide.locator("#plot-suggestions");
const click=name=>guide.getByRole("button",{name,exact:true}).click();
const sample=async name=>{ if(process.env.CATALOG_QA_DIR)await page.screenshot({path:process.env.CATALOG_QA_DIR+"/"+name+".jpg",quality:90}); };
const start=async t=>{
  await click("ტექსტით აღწერა");
  const draft=guide.getByRole("textbox",{name:"ნაკვეთის აღწერა"});
  await draft.fill(t);
  assert.doesNotMatch(await guide.innerText(),/ElevenLabs|ხმას ტექსტად/);
  await click("შერჩევა");
  await panel.waitFor();
};
try{
  await page.goto(base+"/choose/plot",{waitUntil:"networkidle",timeout:75000});
  assert.match(await page.title(),/რა გჭირდება ნაკვეთზე/);
  assert.equal(await page.getByTestId("task-decision-feedback").count(),0);
  await sample("start");
  await start("ვენახში რიგებს შორის 80 სმ, სოფელი სატესტო");
  const margin=panel.getByRole("textbox");
  await margin.fill("10");await click("პასუხის დამატება");
  await output.getByText(/სამუშაო ზოლი 60 სმ/).waitFor();
  assert.match(await output.getByRole("link").first().innerText(),/GR-8003-2/);
  assert.equal(await output.getByRole("link").count(),3);
  const link=page.url();
  assert.ok(link.includes("#selection?") && !decodeURIComponent(link).includes("სოფელი"));
  await sample("rows");
  await page.goBack();
  await margin.waitFor();
  assert.ok(!page.url().includes("margin="));
  await page.goForward();
  await output.getByText(/სამუშაო ზოლი 60 სმ/).waitFor();
  await page.reload({waitUntil:"networkidle",timeout:70000});
  await output.getByText(/სამუშაო ზოლი 60 სმ/).waitFor();
  await output.getByRole("button",{name:/ყველა შესაბამისი მოდელი/}).click();
  assert.equal(await output.getByRole("link").count(),8);
  console.log("Shared URL, back, forward, reload and all 8 models match the 60 cm calculator");
  await click("თავიდან");
  await start("ბოსტანი მაქვს, 5 სოტკა, 300 ლარი");
  await output.getByText(/400 ₾/).waitFor();
  assert.doesNotMatch(await panel.innerText(),/ტრაქტორ/);
  assert.equal(await output.locator('a[href^="tel:"]').count(),1);
  await sample("empty");
  await click("თავიდან");
  await start("რიგებს შორის");
  for (const [v,re] of [["0.6",/60 სმ/],["5000",/აღემატება/],["-5",/უარყოფითი/],["0",/ნულზე მეტი/],["abc",/რიცხვით/]]) {
    await panel.getByRole("textbox").fill(v);await click("პასუხის დამატება");
    await panel.getByRole("status").filter({hasText:re}).waitFor();
  }
  await click("თავიდან");
  await start("შეწამვლა მინდა");
  await guide.locator('a[href="/choose/spray"]').waitFor();
  assert.equal(await output.count(),0);
  await click("თავიდან");
  await start("9 ჰექტარი მაქვს, მიწის დამუშავება მინდა, 2 წელია არ დამიმუშავებია");
  assert.doesNotMatch(await output.innerText(),/მინი მოტობლოკი/);
  assert.match(await panel.innerText(),/ტრაქტორ/);
  await sample("large");
  await page.setViewportSize({width:1366,height:850});
  await sample("largeDesktop");
  assert.deepEqual(errs,[]);
  console.log("Plot metadata, validation, price floor, empty state, other tasks and heavy workload OK");
} catch(e) {
  console.error((await guide.innerText({timeout:1500}).catch(()=>"")).slice(0,650));
  await sample("error");throw e;
} finally {await browser.close();}
