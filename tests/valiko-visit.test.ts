import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import { checkAnswer, localAnswer, modelBody, prepareAdvice, requestData } from "../src/presentations/rodo/valiko/advice";
import { homeQuestion, lifetime, opening, productContext, readVisit, type Turn } from "../src/presentations/rodo/valiko/visit";

const catalog = JSON.parse(readFileSync("data/catalog.json","utf8")) as Catalog;
const first = (type: string) => catalog.products.find(p => p.visible && p.product_type === type)!;
const machine = first("MOTOBLOCK");
const p = productContext(machine)!;
const phrase = (user: string): Turn => ({user, scope:"home", answer:""});
const prepare = (question: string, ids: string[] = []) =>
  prepareAdvice(requestData.parse({ question, ids, history: [], previous: "" }), catalog);

test("home, direct entry, previous job and turning room have distinct questions", () => {
  assert.equal(opening(undefined, []),homeQuestion);
  assert.match(opening(p,[]), /გადატანა|დატოვებ/);
  assert.match(opening(p,[phrase("ვენახი მაქვს")]), /რიგებს შორის/);
  assert.match(opening(p,[phrase("ვენახი მაქვს, რიგებს შორის 2 მეტრია")]), /მოსაბრუნებლად/);
  assert.doesNotMatch(opening(p,[phrase("ვენახი არ მაქვს")]), /რიგებს შორის/);
  assert.doesNotMatch(opening(p,[phrase("იქვე ვტოვებ")]), /გადატანა/);
  assert.match(opening(productContext(first("WATER_PUMP")), [phrase("მდინარიდან მინდა წყალი")]), /სიმაღლე/);
  assert.match(opening(productContext(first("TIRE")), [phrase("ერთს ვცვლი")]), /მეორე/);
  assert.match(opening(productContext(first("AGRI_ATTACHMENT")), []), /რომელ მოტობლოკზე/);
  assert.equal(productContext(first("GENERATOR")), undefined);
});

test("an ambiguous weight and a numeric field with a conflicting value stay out of the opener", () => {
  const published = {...machine, specs:[{key:"weight_kg",label:"წონა",value:"139 კგ"}]};
  assert.equal(productContext(published)?.weight, "139");
  for (const change of [{num_max:129}, {unit:"გ"}, {value:"115–125"}, {num:90}]) {
    const product = {...machine, specs:[{key:"weight_kg",label:"წონა",value:"128",unit:"კგ", ...change}]};
    assert.equal(productContext(product)?.weight,undefined);
  }
});

test("session expires, bounds turns, tolerates invalid storage and masks contact information", () => {
  const value = JSON.stringify({time:100, turns:Array(9).fill(phrase("ჩემი ტელეფონი 555 123 456 example@mail.ge"))});
  assert.equal(readVisit(value,110).length,6);
  assert.doesNotMatch(JSON.stringify(readVisit(value,110)),/555|mail/);
  assert.deepEqual(readVisit(value,100+lifetime),[]);
  assert.deepEqual(readVisit("bad",100),[]);
  assert.deepEqual(readVisit(null,100),[]);
});

test("untrusted products, private drafts and mixed categories never reach the model", () => {
  assert.equal(prepare("რა ღირს?", ["none"]),null);
  assert.equal(prepare("ფასი", [catalog.products.find(p => !p.visible)!.id]),null);
  assert.equal(prepare("ფასი", [machine.id, first("TIRE").id]),null);
  assert.ok(!requestData.safeParse({ids:[machine.id,machine.id],history:[],previous:"",question:"ფასი"}).success);
  assert.ok(!requestData.safeParse({ids:[],history:[],previous:"",question:"ა".repeat(241)}).success);
  assert.ok(!requestData.safeParse({ids:[],history:[],previous:"",question:"კი",price:2}).success);
});

test("fallback links come from the public index, and prices are resolved at request time", () => {
  const soil=prepare("ვენახისთვის მოტობლოკი მჭირდება")!;
  assert.match(localAnswer(soil,catalog).links[0].href,/motoblock$/);
  const pump=prepare("წყლის ტუმბო")!;
  assert.match(localAnswer(pump,catalog).links[0].href,/water-pump$/);
  const changed=structuredClone(machine);
  changed.price.promo=104.50;
  const live={...catalog,products:[changed]};
  const ctx=prepareAdvice({ids:[machine.id],history:[],previous:"",question:"ფასი"},live)!;
  assert.match(localAnswer(ctx,live).text,/104,50 ₾/);
});

test("one bounded response, no private product payload or invented links, prices or measurements", () => {
  const ctx=prepare("რა წონა აქვს?",[machine.id])!;
  const body=modelBody(ctx,"gpt-6.2-sol");
  assert.equal(body.store,false);
  assert.ok(body.max_output_tokens<=750);
  assert.doesNotMatch(body.input,/asset_key|legacy_wp_id|reviewed_gallery/);
  const result={answer:"წონას ერთნაირი კომპლექტით შევადარებდი.",category:"none",product:-1};
  assert.equal(checkAnswer(ctx,result)?.text,result.answer);
  for(const answer of ["მოერგება, თავსებადია.", "გახსენი https://example.org", "წონაა 99999 კგ","ფასი 8888 ლარია."]) {
    assert.equal(checkAnswer(ctx,{...result,answer}),null);
  }
  assert.deepEqual(checkAnswer(ctx,{...result,product:789,category:"https://outside"})?.links,[]);
  assert.equal(checkAnswer(ctx,null),null);
});
