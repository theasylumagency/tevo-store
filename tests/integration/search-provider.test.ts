import test from "node:test";
import assert from "node:assert/strict";
import { searchIntentConfig } from "../../src/lib/catalog/search-provider";
import { POST } from "../../src/app/api/storefront/search-intent/route";

test("AgroTrade search uses only its own runtime key and model", async t => {
  const env = {...process.env};
  t.after(() => { process.env = env; });
  const origin = "https://store.example";
  Object.assign(process.env, {
    PUBLIC_BASE_URL: origin, STOREFRONT_PRESENTATION: "agrotrade",
    RODO_OPENAI_API_KEY: "rodo-only", RODO_SEARCH_MODEL: "rodo-search", RODO_AI_MODEL: "unrelated",
    AGROTRADE_OPENAI_API_KEY: " agro-only ", AGROTRADE_AI_MODEL: " agro-search ",
  });
  const request = () => POST(new Request(origin, {
    method: "POST", headers: {origin}, body: "სარდაფში წყალი ჩამიდგა და მინდა გარეთ ამოვიღო",
  }));
  const network = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:500}));
  assert.deepEqual(searchIntentConfig(), {key:"agro-only", model:"agro-search"});
  delete process.env.AGROTRADE_OPENAI_API_KEY;
  assert.equal(searchIntentConfig(), null);
  assert.deepEqual(await (await request()).json(), {meaning:null, reason:"empty/skipped"});
  process.env.AGROTRADE_OPENAI_API_KEY = "agro-only";
  process.env.AGROTRADE_AI_MODEL = "  ";
  assert.equal(searchIntentConfig(), null);
  assert.deepEqual(await (await request()).json(), {meaning:null, reason:"empty/skipped"});
  assert.equal(network.mock.callCount(), 0);
  process.env.AGROTRADE_AI_MODEL = "agro-search";
  process.env.STOREFRONT_PRESENTATION = "rodo";
  assert.deepEqual(searchIntentConfig(), {key:"rodo-only", model:"rodo-search"});
  delete process.env.RODO_SEARCH_MODEL;
  assert.deepEqual(searchIntentConfig(), {key:"rodo-only", model:"gpt-5.4-nano"});
  delete process.env.RODO_OPENAI_API_KEY;
  assert.equal(searchIntentConfig(), null);
  assert.deepEqual(await (await request()).json(), {meaning:null, reason:"empty/skipped"});
  assert.equal(network.mock.callCount(), 0);
});
