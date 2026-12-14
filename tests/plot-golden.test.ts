import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import { describePlot, measurements, plotLink, readSelection } from "../src/presentations/agrotrade/plot-state";
import { offers, plotExamples, paths } from "../src/presentations/agrotrade/plot-offers";
import { plotFacts, plotHref, readPlot, recommend, limits } from "../src/presentations/agrotrade/soil";

const { products }:Catalog=JSON.parse(readFileSync("data/catalog.json","utf8"));
const facts=plotFacts(products);
const pool=plotExamples(products,new Set(),new Map(facts.map(m=>[m.id,m.width])));

// Anonymised regression examples. No production transcripts or identifying details.
const examples=[
  // Snapshot of the comparative ranking on this fixture, not dealer certification.
  ["10 სოტკა, თიხნარი",{heavySoil:true,goal:"prepare"},"177-4"],
  ["ძლიერი მოტობლოკი მჭირდება",{demand:"strong",goal:"prepare"},"177N"],
  ["20 სოტკა დაუმუშავებელი",{soil:"first",goal:"prepare"},"177-4"],
  ["30 სოტკა პირველი ხვნა",{plow:true,soil:"first",goal:"prepare"},"177-4"],
  ["მიწის მოხვნა",{plow:true,goal:"prepare"},"177-4"],
  ["რიგებს შორის 80 სმ, თითო მხარეს 10",{spacing:"80",margin:"10"},"GR-8003-2"],
  ["ტრაქტორი მინდა",{task:"tractor"},null],
  ["ტრაქტორის დაქირავება მინდა",{task:"tractorService"},null],
  ["მძიმე მოტობლოკი არ მინდა",{light:true,goal:"prepare"},"GR-8005"],
  ["ბალახის მოთიბვა არ მინდა, მიწა უნდა დავამუშაო",{noGrass:true,goal:"prepare"},"GR-8005"],
  ["მოტობლოკი არ მინდა, წყლის ამოტუმბვა მინდა",{task:"water"},null],
  ["მინდა შევწამლო ვენახი",{task:"spray"},null],
  ["9 ჰექტარი მაქვს, მიწის დამუშავება მინდა, 700 ლარი",{budget:"700"},null],
  ["ხუთი ჰექტარი მაქვს. ვაზის დარგვას ვაპირებ",{planting:"vineyard"},"177-4"],
  ["5 სოტკაზე ბოსტანი მინდა დავამუშაო",{goal:"prepare"},"GR-8005"],
  ["რიგებს შორის 80 სმ, თითო მხარეს 10 სმ",{goal:"rows",spacing:"80",margin:"10"},"GR-8003-2"],
  ["ძლიერი მოტობლოკი მინდა, ბიუჯეტი 2000 ლარი",{demand:"strong",budget:"2000"},"177N"],
  ["9 ჰა მიწა მაქვს, 2 წელია არ დამიმუშავებია. ადრე დამუშავებული მიწა იყო, მინდა დავამუშაო",{idleYears:2,soil:"worked"},"177-4"],
] as const;
for(const [raw,expected,first] of examples) test("plot regression · "+raw,()=>{
  const {step,error}=describePlot(raw);
  assert.ok(!error,error);
  for(const [key,value] of Object.entries(expected)) assert.equal(Reflect.get(step,key),value);
  const a=measurements(step);
  const strip=step.goal==="rows" ? limits(a)?.width : undefined;
  const shown=offers(step,pool,step.budget,strip);
  if(step.noGrass) assert.ok(!paths(step).includes("brush"));
  assert.equal(products.find(p=>p.id===shown[0]?.model?.id)?.model??null,first);
  assert.deepEqual(readSelection(new URL(plotLink(step),"https://local").hash),step);
});

test("calculator retains plot conditions, shortlist and one-change alternatives across reload",()=>{
  for(const raw of ["გუთანი მჭირდება","მიწის მოხვნა","9 ჰა, მიწის დამუშავება მინდა, 700 ლარი","მძიმე თიხნარი მიწაა, ძლიერი მოტობლოკი მინდა",
    "5 ჰა მაქვს, აქედან 10 სოტკაზე ვენახის გაშენება მინდა","2 წელია არ დამიმუშავებია, ბოსტანი",
    "რიგებს შორის 80 სმ, თითო მხარეს 10 სმ, მიწა თიხნარია","რიგებს შორის 80 სმ, თითო მხარეს 10 სმ",
    "მძიმე მოტობლოკი არ მინდა","ბიუჯეტი 1500-2000","მიწის დამუშავება მინდა, სიღრმე 50 სმ, ბიუჯეტი 2000 ლარი"]) {
    const {step}=describePlot(raw);
    const a=measurements(step);
    const restored=readPlot(Object.fromEntries(new URL(plotHref(a),"https://local").searchParams))!;
    const result=recommend(facts,restored)!;
    assert.deepEqual(restored,a,raw);
    const strip=step.goal==="rows" ? limits(a)?.width : undefined;
    assert.deepEqual(offers(step,pool,step.budget,strip,true).map(x=>x.model!.id),result.matches.map(x=>x.id),raw);
    assert.deepEqual(offers(step,pool,step.budget,strip).map(x=>x.model!.id),result.picks.map(x=>x.model.id),raw);
    if(step.budget==="700") {
      assert.equal(result.matches.length,0);
      assert.equal(result.changes[0].target,975);
      assert.ok(recommend(facts,result.changes[0].next)!.matches.every(x=>!x.mini));
    }
    if(step.depth==="50") assert.equal(result.changes[0].target,35);
    if(raw.includes("ძლიერი")) assert.ok(step.heavySoil && step.demand==="strong");
  }
});

import { applyMeaning, needsModel, plotSchema, validMeaning } from "../src/presentations/agrotrade/plot-meaning";
import { scrubPlot } from "../src/lib/analytics/search-sample";

const blanks=Object.fromEntries(plotSchema.required.map(k=>[k,null]));
test("a model turn is bounded to categories and literal measurements",()=>{
  const raw="მიწაზე 5 სოტკა მაქვს, 700 ლარი, მსურს გავაფხვიერო";
  const local=describePlot(raw).step;
  const proposal={...blanks,goal:"prepare",area:"5 სოტკა",budget:"700 ლარი",depth:"90 სმ"};
  assert.ok(validMeaning(proposal));
  assert.equal(validMeaning({...proposal,product:"at-001"}),false);
  assert.equal(validMeaning({...proposal,task:"buy"}),false);
  assert.equal(validMeaning({goal:"travel"}),false);
  assert.deepEqual(applyMeaning(raw,local,{...proposal,sku:"untrusted"}),local);
  const merged=applyMeaning(raw,{},proposal);
  assert.equal(merged.area?.sqm,500);
  assert.equal(merged.budget,"700");
  assert.equal(merged.depth,undefined);
  assert.equal(applyMeaning(raw,{budget:"500"},proposal).budget,"500");
  const ambiguous=describePlot("1 5 ჰექტარი, ვენახი მინდა გავაშენო").step;
  assert.equal(applyMeaning("1 5 ჰექტარი",ambiguous,{...blanks,area:"5 ჰექტარი"}).area,undefined);
  assert.equal(applyMeaning("მიწა არასდროს მომიხნავს",{goal:"prepare"},{...blanks,soil:"first"}).soil,"first");
  assert.equal(applyMeaning("ჭიდან ამოქაჩვა",{}, {...blanks,task:"water"}).task,"water");
  assert.equal(applyMeaning("მძიმე არ მინდა",{demand:"heavy"},{...blanks,weight:"light"}).demand,undefined);
  const positive=applyMeaning("თიბვა არ მსურს",{goal:"prepare",cover:"grass"}, {...blanks,mowing:"exclude"});
  assert.deepEqual(paths(positive),["soil"]);
});
test("typed units stay local, spoken turns and complex phrases get semantic analysis",()=>{
  for(const t of ["80 სმ","1200","700 ₾","1,5 ჰა","მთელ ნაკვეთზე","10"]) {
    assert.equal(needsModel(t,false),false,t);
    assert.equal(needsModel(t,true),true,t);
  }
  assert.equal(needsModel("მძიმე მოტობლოკი არ მინდა",false),true);
  assert.equal(needsModel("კარგი იქნება თუ ჭიდან ამოვქაჩავ",false),true);
  const cleaned=scrubPlot("მაქვს 200 მ², 1500-2000 ₾. +995 555 000 000, demo@example.org");
  assert.match(cleaned,/200 მ², 1500-2000 ₾/);
  assert.doesNotMatch(cleaned,/555|demo/);
});
test("soil answer changes advice and eligibility, a technical clearance never widens",()=>{
  const step=describePlot("5 სოტკაზე ვაზი უნდა დავრგო").step;
  assert.ok(offers({...step,soil:"worked"},pool).some(x=>x.model?.mini));
  assert.ok(offers({...step,soil:"first"},pool).every(x=>!x.model?.mini));
  const strict=recommend(facts,measurements({...step,goal:"rows",spacing:"50",margin:"10",budget:"300"}))!;
  assert.equal(strict.matches.length,0);
  assert.deepEqual(strict.changes.map(x=>x.key),["budget"]);
  assert.ok(strict.changes.every(x=>limits(x.next)?.width===30));
});

test("clear typed requests stay local, uncertainty, unparsed units and negation still go to the model",()=>{
  for(const raw of ["10 სოტკა, თიხნარი","რიგებს შორის 80 სმ, თითო მხარეს 10","თითო მხარეს 10",
    "ძლიერი მოტობლოკი 2000 ლარამდე","600 ლარიდან 900-მდე","შეწამვლა მინდა","წყლის ამოტუმბვა","ტრაქტორი მინდა"]) {
    assert.equal(needsModel(raw,false),false,raw);
    assert.equal(needsModel(raw,true),true,raw);
  }
  for(const raw of ["მძიმე მოტობლოკი არ მინდა","ჭიდან ამოქაჩვა მინდა 700 ლარად","მოტობლოკი 15 ცხენის ძალა",
    "მოტობლოკი უკვე მაქვს","შევცდი, ბიუჯეტი 700 ლარია","მინდა დავთესო და ბალახიც გავთიბო"]) {
    assert.equal(needsModel(raw,false),true,raw);
  }
  assert.equal(applyMeaning("10 ლარი",{}, {...blanks,margin:"10"}).margin,undefined);
});
