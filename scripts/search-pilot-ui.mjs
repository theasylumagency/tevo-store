import assert from "node:assert/strict";

export async function testSearchPilot({ browser, base }) {
  const page = await browser.newPage({ viewport: {width:390,height:844} });
  const visible = locator => locator.filter({visible:true}).first();
  try {
    // Real MediaRecorder pipeline, synthetic microphone and offline provider.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const oscillator = ctx.createOscillator();
        const output = ctx.createMediaStreamDestination();
        oscillator.connect(output); oscillator.start();
        return output.stream;
      };
    });
    await page.goto(base);
    const mic = visible(page.getByTestId("voice-search"));
    const input = visible(page.getByTestId("header-search"));
    await mic.click();
    await visible(page.getByRole("button",{name:"დასრულება",exact:true})).waitFor();
    await page.waitForTimeout(350);
    const sent = page.waitForResponse(r=>r.url().endsWith("/api/storefront/transcribe"));
    await mic.click(); assert.equal((await sent).status(),200);
    await page.waitForFunction(()=>document.querySelector('[data-testid="header-search"]')?.value==="სახნავი ტექნიკა მინდა");
    await input.fill("სახნავი ტექნიკა მინდა ეზოსთვის");
    const sample = page.waitForRequest(r=>r.url().endsWith("/search-samples") && r.postDataJSON()?.action==="record");
    await input.press("Enter");
    const logged = await sample;
    assert.equal(logged.postDataJSON().source,"voice");
    assert.equal(logged.postDataJSON().dictated,"სახნავი ტექნიკა მინდა");
    assert.equal(logged.postDataJSON().method,"soil");
    assert.ok(logged.postDataJSON().count>0);
    assert.equal((await logged.response()).status(),204);
    await visible(page.locator("main [data-search-product]")).waitFor();
    const q = "აქედან ყველაზე გამომდგარი რომელია?";
    await input.fill(q); await input.press("Enter");
    await page.waitForURL(u=>u.searchParams.get("q")===q && u.searchParams.has("scope"));
    const scope = new URL(page.url()).searchParams.get("scope").split(",");
    await visible(page.getByText("შენი შერჩეული ვარიანტები",{exact:true})).waitFor();
    assert.ok(scope.length>0);
    await input.fill("როგორ ამოვიღო სითხე ჭიდან"); await input.press("Enter");
    await page.waitForURL(u=>u.searchParams.get("meaning")==="water");
    await visible(page.getByText("წყლის გადატუმბვა",{exact:true})).waitFor();
    const uncertain = "მოტობლოკი მჭირდება, მე მგონი ჰიროკო ქვია.";
    const aiCalls = [];
    page.on("request", req => { if (req.url().endsWith("/search-intent")) aiCalls.push(req.url()); });
    await input.fill(uncertain); await input.press("Enter");
    await page.waitForURL(u => u.searchParams.get("q") === uncertain);
    await visible(page.locator("main [data-search-product]")).waitFor();
    const suggestion = visible(page.locator("main").getByRole("link", {name:"შესაძლოა Hiromiki იგულისხმე?"}));
    await suggestion.click();
    await page.waitForURL(u => u.pathname.endsWith("/motoblock") && u.searchParams.get("brand") === "hiromiki");
    assert.equal(aiCalls.length, 0);
  } finally { await page.close(); }
}
