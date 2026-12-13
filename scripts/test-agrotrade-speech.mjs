// Disposable local build, scripts/voice-provider-fixture.cjs and a generated tone only.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:3174";
assert.equal(new URL(base).hostname,"127.0.0.1");
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ?? "/usr/bin/google-chrome",args:["--no-sandbox"]});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce"});
  page.setDefaultTimeout(12000);
  const errors=[],audio=[],samples=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{
    if (r.url().endsWith("/transcribe")) audio.push(r);
    if (r.url().endsWith("/search-samples")) samples.push(r);
  });
  await page.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.refuseMic) throw new DOMException("denied","NotAllowedError");
      const context=new AudioContext();
      const wave=context.createOscillator(),gain=context.createGain(),out=context.createMediaStreamDestination();
      gain.gain.value=0.15;
      wave.connect(gain).connect(out);
      wave.start();
      window.mute=()=>{gain.gain.value=0};
      window.track=out.stream.getAudioTracks()[0];
      return out.stream;
    };
  });
  await page.goto(base+"/choose/soil",{waitUntil:"networkidle",timeout:40000});
  const guide=page.locator("#plot-guide:visible");
  const mic=guide.getByTestId("plot-mic");
  const listening=guide.getByRole("button",{name:"დასრულება",exact:true});
  const value=k=>guide.locator('input[name="'+k+'"]').inputValue();
  const capture=async n=>{if(process.env.CATALOG_QA_DIR)await page.screenshot({path:process.env.CATALOG_QA_DIR+"/speech-"+n+".jpg",quality:88});};
  const layout=async label=>{
    for(const width of [320,390,430,768,1024,1366,390]){
      await page.setViewportSize({width,height:850});
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),label+" page "+width);
      assert.deepEqual(await guide.evaluate(el=>[...el.querySelectorAll("button,label,fieldset,section")].filter(node=>node.clientWidth && node.scrollWidth>node.clientWidth+1).map(x=>x.innerText)),[],label+" controls "+width);
      if([390,1366].includes(width))await capture(label+width);
    }
  };
  await mic.waitFor();
  await layout("start");
  await mic.click();await listening.waitFor();
  await guide.getByRole("button",{name:"გაუქმება"}).click();
  assert.equal(audio.length,0);
  assert.equal(await page.evaluate(()=>window.track.readyState),"ended");
  await page.evaluate(()=>{window.refuseMic=true;});
  await mic.click();
  await guide.getByText(/მიკროფონზე წვდომა გამორთულია/).waitFor();
  await page.evaluate(()=>{window.refuseMic=false;});
  await mic.click();await listening.waitFor();
  await page.waitForTimeout(420);
  await page.evaluate(()=>window.mute());
  await page.waitForTimeout(2400);
  assert.equal(audio.length,0,"a thinking pause must not submit a plot");
  const draft=guide.getByRole("textbox",{name:"ნაკვეთის აღწერა"});
  await draft.waitFor();
  assert.ok((await draft.inputValue()).includes("ვენახში"));
  assert.equal(audio.length,1);
  assert.equal(audio[0].headers()["x-voice-purpose"],"plot");
  assert.equal(await value("spacing"),"");
  assert.equal(await page.evaluate(()=>window.track.readyState),"ended");
  await layout("review");
  const edited=(await draft.inputValue()).replace("1500","1200");
  await draft.fill(edited);
  await guide.getByRole("button",{name:"ფორმაში გადატანა"}).click();
  for (const [key,v] of Object.entries({spacing:"90",margin:"10",depth:"20",budget:"1200"})) assert.equal(await value(key),v);
  assert.equal(page.url(),base+"/choose/soil");
  await guide.getByRole("button",{name:/მაჩვენე 4 მოდელი/}).click();
  await page.waitForURL("**/choose/soil?**#task-products");
  assert.ok(!decodeURIComponent(page.url()).includes("ვენახში"));
  assert.equal(samples.length,0);
  assert.equal(new URL(page.url()).searchParams.get("budget"),"1200");
  const search=page.getByTestId("voice-search").filter({visible:true}).first();
  await search.click();
  await page.getByRole("button",{name:"დასრულება",exact:true}).first().waitFor();
  await page.waitForTimeout(400);
  await search.click();
  await page.waitForURL(u=>u.searchParams.get("q")==="მოტობლოკი");
  assert.equal(audio.length,2);
  assert.equal(audio[1].headers()["x-voice-purpose"],undefined);

  // A temporary search failure must not discard speech or submit a second recording.
  const query="სარდაფში წყალი ჩამიდგა და მინდა გარეთ ამოვიღო.";
  const interpretations=[];
  await page.route("**/api/storefront/transcribe",route=>route.fulfill({json:{text:query}}));
  await page.route("**/api/storefront/search-intent",async route=>{
    interpretations.push(route.request().postData());
    if (interpretations.length===1) return route.fulfill({json:{meaning:null,reason:"empty/unavailable"}});
    await new Promise(resolve=>setTimeout(resolve,4300));
    await route.fulfill({json:{meaning:"water"}});
  });
  await page.goto(base+"/",{waitUntil:"networkidle",timeout:40000});
  await search.click();
  await page.getByRole("button",{name:"დასრულება",exact:true}).first().waitFor();
  await page.waitForTimeout(400);
  await search.click();
  const retry=page.getByRole("button",{name:"ხელახლა ცდა",exact:true});
  await retry.waitFor();
  assert.equal(new URL(page.url()).pathname,"/");
  assert.equal(await page.getByTestId("header-search").filter({visible:true}).first().inputValue(),query);
  for (const width of [320,390,1366,390]) {
    await page.setViewportSize({width,height:850});
    assert.ok(await retry.evaluate(el=>el.getBoundingClientRect().right<=innerWidth && document.documentElement.scrollWidth<=innerWidth));
  }
  assert.equal(audio.length,3);
  await retry.click();
  await page.waitForURL(url=>url.searchParams.get("q")===query && url.searchParams.get("meaning")==="water");
  assert.equal(audio.length,3);
  assert.deepEqual(interpretations,[query,query]);
  await page.getByText("წყლის გადატუმბვა",{exact:true}).first().waitFor();

  // Unknown equipment, known land. The visitor can switch between touch and voice.
  await page.goto(base+"/choose/soil",{waitUntil:"networkidle",timeout:40000});
  const description="დაახლოებით 9 ჰექტარი მიწა მაქვს. 2 წელია არ დამიმუშავებია. არ ვიცი რა მჭირდება. რას მეტყვით?";
  const click=name=>guide.getByRole("button",{name,exact:true}).click();
  await click("ტექსტით აღწერა");
  await draft.fill(description);
  await guide.getByText("დაახლოებით 9 ჰა · 2 წელია მიწა არ დამუშავებულა").waitFor();
  await guide.getByText("რისი გაკეთება გინდა პირველ რიგში?").waitFor();
  assert.equal(await guide.getByRole("form").count(),0);
  assert.equal(await page.getByTestId("task-products").first().isVisible(),false);
  await guide.scrollIntoViewIfNeeded();
  assert.ok(await mic.evaluate(button=>button.getBoundingClientRect().bottom<=innerHeight));
  await layout("nine");
  await click("დათესვა ან დარგვა");
  await click("მთელ ნაკვეთზე");
  await guide.getByText(/90 კმ/).waitFor();
  await click("ბუჩქები ან ამონაყარია");
  await guide.getByText(/რამდენად ხშირია ამონაყარი/).waitFor();
  await click("უკან");await click("უკან");await click("უკან");
  const sampleCount=samples.length;
  const speak=async text=>{
    await page.route("**/api/storefront/transcribe",route=>route.fulfill({json:{text}}),{times:1});
    await mic.click();await listening.waitFor();
    await page.waitForTimeout(430);
    await listening.click();
  };
  for (const [width,height] of [[1024,730],[320,568],[390,844]]) {
    await click("დახურვა");
    await page.setViewportSize({width,height});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await speak(description);
    await guide.getByText("რისი გაკეთება გინდა პირველ რიგში?").waitFor();
    await page.waitForFunction(()=> {
      const panel=document.querySelector("#plot-guide[data-guided]");
      const visible=el=>el && el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight;
      return panel && ["h2",'[data-testid="plot-mic"]','[role="status"] p'].every(key=>visible(panel.querySelector(key)));
    });
    await capture("firstVoice"+width);
  }
  await speak("ჯერ არ ვიცი");
  await guide.getByText("ახლა რა მდგომარეობაშია ნაკვეთი?").waitFor();
  assert.equal(await draft.inputValue(),description);
  await click("ძირითადად ბალახია");
  const panel=guide.getByRole("region",{name:"ნაკვეთის დაზუსტება"});
  assert.match(await panel.innerText(),/დაახლოებით 9 ჰა · 2 წელია დაუმუშავებელია.*ძირითადად ბალახია/);
  assert.equal(await panel.getByRole("link",{name:"სათიბის შერჩევა",exact:true}).count(),0);
  await layout("density");
  await speak("მიწა თითქმის არ ჩანს");
  await panel.getByText("მხოლოდ მოთიბვა მინდა").waitFor();
  assert.match(await panel.innerText(),/ხშირია, მიწა თითქმის არ ჩანს/);
  assert.doesNotMatch(await panel.innerText(),/რა ფართობს გათიბავ|რამდენად ხშირია ბალახი/);
  await click("მხოლოდ მოთიბვა მინდა");
  await click("მთელ ნაკვეთზე");
  await panel.getByText(/გათიბავ.*90 კმ/).waitFor();
  await click("უკან");await click("მხოლოდ ნაწილზე");
  assert.equal(await panel.getByRole("link",{name:"სათიბის შერჩევა",exact:true}).getAttribute("href"),"/choose/grass");
  assert.doesNotMatch(await panel.innerText(),/90 კმ/);
  await click("უკან");await click("უკან");await click("უკან");await click("უკან");
  await speak("ძირითადად ხშირი ბალახია");
  await panel.getByText("მხოლოდ მოთიბვა მინდა").waitFor();
  assert.equal(await panel.getByText("ზუსტად არ ვიცი").count(),0);
  await click("უკან");await click("უკან");
  await speak("მთელი ნაკვეთი ბუჩქებითაა დაფარული");
  await guide.getByText(/რამდენად ხშირია ამონაყარი/).waitFor();
  await click("უკან");
  await click("რიგებს შორის მიწის დამუშავება");
  await speak("მეტრი და ოცი");
  await guide.getByRole("heading",{name:/რამდენ სანტიმეტრს დატოვებ/}).waitFor();
  const number=guide.getByRole("textbox",{name:/რამდენ სანტიმეტრს დატოვებ/});
  await number.fill("65");await click("შემდეგი");
  await guide.getByText(/ზოლი აღარ რჩება/).waitFor();
  await number.fill("10");await click("შემდეგი");
  await guide.getByText(/120 − 2 × 10 = 100 სმ/).waitFor();
  await click("ფორმაში გადატანა");
  assert.equal(await value("spacing"),"120");
  assert.equal(await value("margin"),"10");
  assert.ok(audio.slice(3).every(r=>r.headers()["x-voice-purpose"]==="plot"));
  assert.equal(samples.length,sampleCount);
  assert.deepEqual(interpretations,[query,query]);
  assert.equal(page.url(),base+"/choose/soil");
  assert.ok(await page.getByTestId("task-products").first().isVisible());
  await page.goto(base+"/info/privacy",{waitUntil:"domcontentloaded",timeout:35000});
  await page.getByText(/ElevenLabs/).first().waitFor();
  assert.deepEqual(errors,[]);
  console.log("Plot and header voice, pause, denial, cancellation, edit, confirmation, results, privacy OK");
} finally { await browser.close(); }
