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
        const gain = ctx.createGain();
        gain.gain.value = 0;
        oscillator.connect(gain).connect(output);
        oscillator.start();
        window.testMicLevel = level => { gain.gain.value = level; };
        window.testMicTrack = output.stream.getAudioTracks()[0];
        return output.stream;
      };
    });
    await page.goto(base);
    const mic = visible(page.getByTestId("voice-search"));
    const input = visible(page.getByTestId("header-search"));
    await input.waitFor();
    await mic.waitFor();
    if (["asylum-lab", "rodo"].includes(process.env.STOREFRONT_PRESENTATION)) {
      const dialogue = page.getByTestId("lab-dialogue");
      assert.equal(await dialogue.getByTestId("header-search").filter({ visible: true }).count(), 1);
      assert.equal(await dialogue.getByTestId("voice-search").filter({ visible: true }).count(), 1);
      assert.equal(await page.getByTestId("header-search").filter({ visible: true }).count(), 1, "no duplicate header search on Lab home");
      assert.equal(await page.getByTestId("voice-search").filter({ visible: true }).count(), 1, "one voice control on Lab home");
    }
    const requests = [];
    page.on("request", r => { if (r.url().endsWith("/transcribe")) requests.push(r); });
    const setLevel = value => page.evaluate(level => window.testMicLevel(level), value);
    const listening = visible(page.getByRole("button", { name: "დასრულება", exact: true }));
    const sample = () => page.waitForRequest(r => r.url().endsWith("/search-samples") && r.postDataJSON()?.action === "record");
    const phrase = "სახნავი ტექნიკა მინდა";
    await input.fill("170F");
    await mic.click();
    await listening.waitFor();
    await visible(page.getByRole("button", {name: "გაუქმება"})).click();
    assert.equal(await input.inputValue(), "170F");
    assert.equal(await page.evaluate(() => window.testMicTrack.readyState), "ended");
    assert.equal(requests.length, 0);

    await mic.click();
    await listening.waitFor();
    await page.waitForTimeout(300);
    await mic.click();
    await visible(page.getByText("ხმა ვერ გავიგეთ.", {exact: false})).waitFor();
    assert.equal(requests.length, 0);
    assert.equal(await input.inputValue(), "170F");

    // A mid-sentence pause must not submit. Only the final silence ends this recording.
    await mic.click();
    await listening.waitFor();
    await setLevel(0.2); await page.waitForTimeout(350); await setLevel(0);
    await page.waitForTimeout(850);
    await setLevel(0.2); await page.waitForTimeout(350);
    const automatic = sample();
    await setLevel(0);
    await page.waitForURL(u => u.searchParams.get("q") === phrase);
    const logged = await automatic;
    assert.equal(requests.length, 1);
    assert.equal(logged.postDataJSON().source, "voice");
    assert.equal(logged.postDataJSON().method, "soil");
    assert.ok(logged.postDataJSON().count > 0 && logged.postDataJSON().elapsed >= 3000);
    assert.equal((await logged.response()).status(), 204);
    const resultsSearch = visible(page.locator("[data-storefront-header]").getByTestId("header-search"));
    await resultsSearch.waitFor();
    assert.equal(await resultsSearch.inputValue(), phrase);
    assert.equal(await page.locator("[data-storefront-header]").getByTestId("header-search").filter({ visible: true }).count(), 1, "search returns to navigation on results");
    await visible(page.locator("main [data-search-product]")).waitFor();

    // Another recording can finish manually in noise and repeat the same search.
    const repeated = sample();
    await mic.click(); await listening.waitFor();
    await setLevel(0.2); await page.waitForTimeout(350); await mic.click();
    const repeat = await repeated;
    assert.equal(requests.length, 2);
    assert.notEqual(repeat.postDataJSON().id, logged.postDataJSON().id);
    const correction = page.waitForRequest(r => r.url().endsWith("/search-samples") && r.postDataJSON()?.outcome === "reformulated");
    const revised = phrase + " ეზოსთვის";
    await input.fill(revised); await input.press("Enter");
    await page.waitForURL(u => u.searchParams.get("q") === revised);
    assert.equal((await correction).postDataJSON().id, repeat.postDataJSON().id);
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
    // Reported in production: a brand named only in passing, inside a question, with no product type.
    const passing = "ეგეთი რამაცა მირჩიეს, ჰირომიკო ქვია, მე მგონი. რა არის ნეტავ?";
    await input.fill(passing); await input.press("Enter");
    await page.waitForURL(u => u.searchParams.get("q") === passing);
    await visible(page.locator("main [data-search-product]")).waitFor();
    await visible(page.locator("main").getByText("Hiromiki ჩვენს კატალოგში", {exact: false})).waitFor();
    const shoppingQuestion = "მოტობლოკი, მოტობლოკს ვეძებ და რას მირჩევთ?";
    await input.fill(shoppingQuestion); await input.press("Enter");
    await page.waitForURL(u => u.searchParams.get("q") === shoppingQuestion);
    await visible(page.locator("main [data-search-product]")).waitFor();
    assert.equal(aiCalls.length, 0);
  } finally { await page.close(); }
}
