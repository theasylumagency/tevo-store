import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import { followUp, understandPlot } from "../src/presentations/agrotrade/plot-dictation";
import { nextTopic, type PlotContext } from "../src/presentations/agrotrade/plot-context";
import { offers, paths, plotExamples, soilComparison } from "../src/presentations/agrotrade/plot-offers";
import { plotFacts } from "../src/presentations/agrotrade/soil";

const {products}:Catalog=JSON.parse(readFileSync("data/catalog.json","utf8"));
const widths=new Map(plotFacts(products).map(p=>[p.id,p.width]));
const pool=plotExamples(products,new Set(),widths);
const initial=understandPlot("დაახლოებით 9 ჰექტარი მიწა მაქვს. 2 წელია არ დამიმუშავებია. არ ვიცი რა მჭირდება. რას მეტყვით?").context;
const reply=(context:PlotContext,text:string)=>({...context,...followUp(context,nextTopic(context)??"goal",text)});

test("show real examples before a reply; narrow or change without a density question",()=>{
  assert.deepEqual(offers(initial,pool).map(m=>m.kind),["brush","lawn","soil","ride"]);
  const grass=reply(initial,"ბალახი მაწუხებს");
  assert.deepEqual(paths(grass),["brush","lawn"]);
  assert.equal(nextTopic(grass),"cut");
  assert.deepEqual(paths(reply(grass,"ღობესთან")),["brush"]);
  assert.deepEqual(paths(reply(grass,"გაზონზე")),["lawn"]);
  assert.deepEqual(paths(reply(grass,"მთელ ნაკვეთზე")),["field"]);
  const potatoes=reply(grass,"ბალახის მოცილება იმიტომ მინდა, რომ გაზაფხულზე კარტოფილის დათესვას ვაპირებ.");
  assert.equal(potatoes.area?.sqm,90000);
  assert.equal(potatoes.idleYears,2);
  assert.deepEqual(paths(potatoes),["soil","brush"]);
  assert.deepEqual(paths(reply(potatoes,"კვადროციკლი მინდა")),["ride"]);
  assert.deepEqual(paths(understandPlot("9 ჰა მიწაა და ძირითადად ბალახია").context),["brush","lawn"]);
});

test("whole plots prioritize a wider pass within budget and switch to field mowing",()=>{
  const prep=understandPlot("9 ჰა მაქვს, ბალახია და კარტოფილის დათესვას ვაპირებ").context;
  const whole=offers(reply(prep,"მთელ ნაკვეთზე"),pool,"1200");
  const part=offers(reply(prep,"მხოლოდ ნაწილზე"),pool,"1200");
  assert.ok(whole[0].width!>part[0].width!);
  assert.ok((whole[0].price.promo??whole[0].price.base)!<=1200);
  assert.deepEqual(paths(reply(prep,"მთელ ნაკვეთზე")),["soil","field"]);
  assert.deepEqual(paths(understandPlot("ბალახი მთელ ნაკვეთზეა").context),["field"]);
});

test("a known vineyard area gives a stable price and width comparison before confirming the whole plot",()=>{
  const plan=understandPlot("5 ჰექტარი მიწა მაქვს. ვენახის დარგვას ვაპირებ").context;
  const first=offers(plan,pool);
  const all=reply(plan,"მთელ ნაკვეთზე");
  assert.equal(all.scope,"whole");
  assert.equal(plan.scope,undefined);
  assert.deepEqual(first,offers(all,pool));
  assert.deepEqual(first.map(x=>x.width),[140,60]);
  const details=soilComparison(plan,first)!.details;
  assert.equal(details.get(first[0].href)?.distance,"35,7 კმ");
  assert.equal(details.get(first[1].href)?.distance,"83,3 კმ");
  assert.equal(details.get(first[1].href)?.reason,"175 ₾-ით იაფი");
  const part=reply(plan,"მხოლოდ ნაწილზე");
  assert.equal(soilComparison(part,offers(part,pool))?.area,undefined);
  const one=reply(part,"1 ჰა");
  assert.equal(one.area?.sqm,50000);
  assert.equal(one.workArea?.sqm,10000);
  assert.equal(soilComparison(one,offers(one,pool))?.area?.sqm,10000);
  const both=understandPlot("5 ჰექტარი მიწა მაქვს, აქედან 1 ჰექტარზე ვენახის გაშენება მინდა").context;
  assert.equal(both.area?.sqm,50000);
  assert.equal(both.workArea?.sqm,10000);
  assert.equal(both.scope,"part");
  assert.equal(reply(plan,"რიგებს შორის").goal,"rows");
});

test("keep budget caps, smaller properties and unclear areas distinct from a confirmed hectare",()=>{
  const plan=understandPlot("5 ჰექტარზე ვენახი უნდა გავაშენო").context;
  const limited=offers(plan,pool,"800");
  assert.deepEqual(limited,offers({...plan,scope:"whole"},pool,"800"));
  assert.ok(limited.length && limited.every(x=>(x.price.promo??x.price.base)!<=800));
  assert.equal(offers(plan,pool,"399").length,0);
  const small=understandPlot("150 მ² მაქვს, მიწის დამუშავება მინდა").context;
  assert.equal(offers(small,pool)[0].width,30);
  const unsure=understandPlot("1 5 ჰა ვენახის დარგვას ვაპირებ").context;
  const details=soilComparison(unsure,offers(unsure,pool))!.details;
  assert.ok([...details.values()].every(it=>it.distance===undefined));
});

test("farm recommendations exclude children's vehicles, duplicate colors, unsupported mowers and unavailable products",()=>{
  const vehicles=offers({goal:"travel"},pool);
  assert.ok(vehicles.length>1);
  assert.ok(vehicles.every(m=>!m.name.includes("საბავშვო")));
  assert.equal(vehicles.filter(m=>m.name.includes("Fixtop")).length,1);
  assert.equal(offers({goal:"mow",cut:"lawn"},pool).every(m=>m.name.includes("გაზონის საკრეჭი")),true);
  assert.equal(offers({goal:"mow",cut:"field"},pool).every(m=>m.name.includes("მოტობლოკი")),true);
  const adult=products.find(p=>p.product_type==="ATV" && p.attributes.audience==="მოზრდილი")!;
  const removed=plotExamples([{...adult,visible:false},{...adult,attributes:{audience:"საბავშვო"}},
    {...adult,availability:{...adult.availability,status:"out_of_stock"}}],new Set(),widths);
  assert.deepEqual(removed,[]);
});

test("known prices and measured row width constrain examples before opening the full list",()=>{
  assert.deepEqual(offers(initial,pool,"350").map(p=>p.kind),["brush"]);
  const rows=offers({goal:"rows"},pool,"1500",70);
  assert.ok(rows.length>0 && rows.every(x=>x.width!<=70 && (x.price.promo??x.price.base)!<=1500));
  assert.deepEqual(offers({goal:"rows"},pool,"1",70),[]);
  assert.deepEqual(offers({cover:"brush"},pool),[]);
});
