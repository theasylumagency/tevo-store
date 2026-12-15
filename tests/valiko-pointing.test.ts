import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import { checkAnswer, prepareAdvice, requestData } from "../src/presentations/rodo/valiko/advice";
import { visualAnswer, illustrate, pointedIndex } from "../src/presentations/rodo/valiko/pointing";
import type { Answer } from "../src/presentations/rodo/valiko/visit";

const cat = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const media = new Set(cat.products.flatMap(p => p.media.map(i => i.file)));
const initial = "ტრაქტორივით როა პატარა ის მინდოდა";
const correction = "არა კაცო, ზედ რო ჯდები, იმას ვამბობ.";
const ids = (a: Answer) => a.visuals?.map(v => v.id) ?? [];
const context = (question: string, shown: string[] = [], previous = "", catalog = cat) =>
  prepareAdvice(requestData.parse({ids: [], question, history: [], previous, shown}), catalog)!;
const reply = (question: string, prev?: Answer, catalog = cat) =>
  visualAnswer(context(question, prev ? ids(prev) : [], prev?.text, catalog), catalog, media)!;
const first = reply(initial);
const row = reply(correction, first);
const atvs = reply("აი, შუაში როა, ეგ!", row);

test("the visitor's visual description, correction and gesture reach actual ATVs", () => {
  assert.match(first.text, /ალბათ მოტობლოკს/);
  assert.match(first.links[0].href, /motoblock$/);
  assert.equal(first.visuals?.length, 3);
  assert.ok(first.visuals?.every(v => v.kind === "product" && v.image?.startsWith("/media/")));
  assert.match(row.text, /^ააა, მივხვდი/);
  assert.doesNotMatch(row.text, /მოტობლოკ|გასაგებია|კაცო|ძმაო|ბიჭო/);
  assert.deepEqual(ids(row), ["tractor", "quad", "rider"]);
  assert.deepEqual(row.links, []);
  assert.equal(atvs.links[0].href.endsWith("/atv"),true);
  assert.equal(atvs.visuals?.length,3);
  assert.ok(atvs.visuals?.every(v=>v.kind === "product" && !v.label.includes("საბავშვო")));
  assert.deepEqual(reply("კვადროციკლი",row),atvs);
  for (const item of [first, row, atvs]) assert.doesNotMatch(JSON.stringify(item),/₾|price|კალათაში|იყიდე/);
});

test("do not claim the illustrative mini tractor or a riding mower is a stock item", () => {
  for (const pointing of ["მარცხენა", "მესამე", "დასაჯდომი სათიბი"]) {
    const a = reply(pointing,row);
    assert.match(a.text, /ვერ ვპოულობ/);
    assert.equal(a.links.length, 0);
    assert.ok(a.visuals?.every(v => v.kind === "example"));
  }
  assert.doesNotMatch(reply("ზედ რომ ჯდები, ის",first).text,/ააა/);
  assert.deepEqual(reply("არცერთი არ ჰგავს",row).links, []);
  assert.equal(visualAnswer(context("ტრაქტორივით პატარა არ მინდა"), cat, media),null);
  assert.doesNotMatch(reply("პატარა ტრაქტორივით არის, მიწის დასამუშავებლად მინდა").text, /მისაბმელით/);
});

test("point to the last displayed order even if the catalog is reordered, repriced or unpublished", () => {
  const live = structuredClone(cat);
  live.products.reverse();
  const p = live.products.find(p => p.id === ids(atvs)[1])!;
  p.price.promo = 1850.50;
  const a = reply("მეორე რა ღირს?",atvs,live);
  assert.deepEqual(ids(a), [p.id]);
  assert.match(a.text,/1850,50 ₾/);
  const about = context("შუაში რომაა, რამდენს იწონის?", ids(atvs), atvs.text, live);
  assert.equal(visualAnswer(about, live, media), null);
  assert.deepEqual(about.evidence.map(f=>f.name),[p.name]);
  assert.doesNotMatch(reply("მეორე",atvs,live).text,/₾/);
  p.visible = false;
  assert.deepEqual(ids(reply("შუაში რომაა ეგ",atvs,live)), []);
  assert.ok(!requestData.safeParse({ids:[],question:"ეგ",shown:["https://example.org"],history:[],previous:""}).success);
  assert.ok(!requestData.safeParse({ids:[],question:"ეგ",shown:["quad","quad"],history:[],previous:""}).success);
});

test("keep ordinary replies out of the ordinal selector and clarify ambiguous gestures", () => {
  assert.equal(pointedIndex("პირველად ვამუშავებ მიწას",3),undefined);
  assert.equal(pointedIndex("შუაში რომაა არა",3),undefined);
  assert.equal(pointedIndex("რიგის შუაში 2 მეტრია",3),undefined);
  assert.equal(pointedIndex("აი შუაში",2),-1);
  assert.equal(pointedIndex("მეორე თუ მესამე?",3),-1);
  assert.equal(pointedIndex("მარჯვნივ როა ეგ",3),2);
  assert.equal(pointedIndex("მარცხენა",0),undefined);
});

test("media failure does not break pointing and a model cannot inject a picture or a form of address", () => {
  const fallback = visualAnswer(context(initial),cat,new Set())!;
  assert.deepEqual(ids(fallback),["walk"]);
  const ctx = context("მოტობლოკს ვეძებ");
  for (const answer of ["ბიჭო, აი.", "კარგი, ძმაო.", "კაცო, რა გინდა?"]) {
    assert.equal(checkAnswer(ctx, {answer,category:"MOTOBLOCK",product:-1}),null);
  }
  const approved = checkAnswer(ctx, {answer:"მოტობლოკს ხომ არ ეძებ?",category:"MOTOBLOCK",product:-1})!;
  assert.deepEqual(ids(illustrate(approved, ctx, cat, media)), ids(first));
  assert.ok(!illustrate({text:"აბა",links:[{label:"x",href:"https://example.org"}]},ctx,cat,media).visuals);
});
