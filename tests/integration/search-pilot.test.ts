import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { POST as collect } from "../../src/app/api/storefront/search-samples/route";
import { POST as transcribe } from "../../src/app/api/storefront/transcribe/route";
import { POST as interpret } from "../../src/app/api/storefront/search-intent/route";
import { searchReport } from "../../src/lib/analytics/search-report";

test("search samples respect privacy signals, deduplicate retries and link corrections", async () => {
  const origin = "https://rodo.example";
  Object.assign(process.env,{ DATABASE_URL: "pglite:memory", PUBLIC_BASE_URL: origin, STORE_ID: "rodo", REVIEW_MODE:"0" });
  const request = (data: unknown, headers = {}) => new Request(origin, {method:"POST", headers:{origin,...headers},body: JSON.stringify(data)});
  const id = randomUUID();
  const row = { action:"record", id, version:"ka-1", source:"voice", origin:"compare", phrase:"სახნავი 555 12 34 56",
    dictated:"სახნავე", context:["at-8425"], shown:["at-8425"], count:1, elapsed:38, method:"soil" };
  assert.equal((await collect(request(row,{origin:"https://elsewhere.test"}))).status,403);
  await collect(request(row,{dnt:"1"})); await collect(request(row,{"sec-gpc":"1"}));
  assert.equal((await searchReport(7,false)).recent.length,0);
  for (let i=0; i<2; i++) assert.equal((await collect(request(row))).status,204);
  assert.equal((await collect(request({action:"outcome",id,outcome:"reformulated",detail:"მოტობლოკი მინდა"}))).status,204);
  const { recent,groups } = await searchReport(7,false);
  assert.equal(recent.length,1); assert.equal(groups[0].misses,1);
  assert.doesNotMatch(recent[0].phrase,/555/); assert.equal(recent[0].reformulation,"მოტობლოკი მინდა");
  assert.equal((await searchReport(7,true)).recent.length,0);
  assert.equal((await transcribe(request("not audio"))).status,415);
  delete process.env.RODO_OPENAI_API_KEY;
  assert.equal((await transcribe(request("audio",{"content-type":"audio/webm"}))).status,503);
  assert.deepEqual(await (await interpret(request("რაღაც ბუნდოვანი"))).json(),{meaning:null,reason:"empty/skipped"});
});
