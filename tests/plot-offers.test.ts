import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import { followUp, understandPlot } from "../src/presentations/agrotrade/plot-dictation";
import { nextTopic, type PlotContext } from "../src/presentations/agrotrade/plot-context";
import { offers, paths, plotExamples, soilComparison } from "../src/presentations/agrotrade/plot-offers";
import { plotFacts, priceDifference, recommend } from "../src/presentations/agrotrade/soil";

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
  assert.deepEqual(first.map(x=>x.width),[140,120]);
  const details=soilComparison(plan,first)!.details;
  assert.equal(details.get(first[0].href)?.distance,"35,7 კმ");
  assert.equal(details.get(first[1].href)?.distance,"41,7 კმ");
  assert.deepEqual(first[0].reasons,["work"]);
  assert.equal(priceDifference(first[0].model!,first[0].model!),undefined);
  assert.equal(priceDifference(first[1].model!,first[0].model!),"199 ₾-ით მეტი");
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
  assert.equal(limited.length,0,"large plots must not fall back to a mini to spend a small budget");
  const affordable=offers(plan,pool,"1200");
  assert.ok(affordable.length && affordable.every(x=>(x.price.promo??x.price.base)!<=1200));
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

import { describePlot, measurements, plotLink, readSelection } from "../src/presentations/agrotrade/plot-state";
import { selectPlot, initialPlot, validatePlot } from "../src/presentations/agrotrade/soil";
import { minimumPrice } from "../src/presentations/agrotrade/plot-offers";

test("one ranking for the conversational results and the full row calculator",()=>{
  for (const size of [40,60,80,130,200]) {
    const c=describePlot("რიგებს შორის "+(size+20)+" სმ, თითო მხარეს 10 სმ").step;
    const matches=selectPlot(plotFacts(products),measurements(c))!;
    const all=offers(c,pool,undefined,size,true);
    assert.deepEqual(all.map(x=>x.model!.id),matches.map(m=>m.id));
    assert.equal(offers(c,pool,undefined,size)[0].width,Math.max(...matches.map(m=>m.width!)));
    assert.equal(all[0].width,({40:40,60:60,80:60,130:120,200:140} as Record<number,number>)[size]);
  }
  assert.equal(describePlot("რიგებს შორის 80 სმ").step.spacing,"80");
  assert.ok(validatePlot({...initialPlot,spacing:"0.6",margin:"0"}).error?.includes("60 სმ"));
  for(const invalid of ["5000","0","-5","abc"]) assert.ok(validatePlot({...initialPlot,spacing:invalid,margin:"1"}).error);
});

test("workload and explicit horsepower affect comparison without silently overspending",()=>{
  for(const description of ["9 ჰა მიწის დამუშავება მინდა","ორი წელი დაუმუშავებელი მიწაა, გადავბარო","მძიმე, თიხნარი მიწა","ძლიერი მოტობლოკი მჭირდება"]){
    const list=offers(describePlot(description).step,pool);
    assert.ok(list.length && list.every(x=>x.model && !x.model.mini),description);
  }
  assert.equal(offers(describePlot("ძლიერი მოტობლოკი მინდა 2000 ლარამდე").step,pool)[0].model?.horsepower,10);
  const heavy=offers(describePlot("მძიმე თიხნარი მიწაა").step,pool);
  assert.ok(heavy.every(x=>x.model!.weight!>84 && x.model!.weight!<350));
  assert.ok(heavy[1].model!.horsepower!>heavy[0].model!.horsepower!);
  for(const [raw,low,high] of [["600 ლარიდან 900-მდე",600,900],["1500-2000",1500,2000],["ბიუჯეტი 1500–2000 ₾",1500,2000],["1,500 ₾",0,1500],["1 500",0,1500],["2 ათასი",0,2000],["700 ₾",0,700]] as const){
    const c=describePlot(raw).step;
    const prices=offers(c,pool).map(x=>x.model!.budget!);
    assert.equal(Number(c.minBudget??0),low);
    assert.equal(Number(c.budget),high);
    assert.ok(prices.length && prices.every(p=>p>=low && p<=high),raw);
    const eligible=offers(c,pool,undefined,null,true);
    assert.equal(prices[0],eligible[0].model!.budget,raw);
    assert.equal(new Set(offers(c,pool).map(x=>x.href)).size,prices.length);
    assert.equal(Math.min(...prices),Math.min(...eligible.map(x=>x.model!.budget!)),raw);
  }
  assert.equal(minimumPrice(describePlot("300 ლარი").step,pool),400);
  assert.equal(offers(describePlot("300 ლარი").step,pool).length,0);
});

test("Georgian units, negation, product aliases, task handoffs and private share links",()=>{
  for(const raw of ["ბოსტანი","გადავბარო","დავამუშაო","კულტივატორი","მოტოკულტივატორი","ფრეზი","მოტობოლკი","motobloki","мотоблок"]){
    assert.equal(describePlot(raw).step.goal,"prepare",raw);
  }
  for(const raw of ["ATV","კვადრო"]) assert.equal(describePlot(raw).step.goal,"travel");
  for(const [raw,task] of [["შეწამვლა მინდა","spray"],["წყლის ამოტუმბვა","water"],["გენერატორი","power"],["ტრაქტორი","tractor"]]){
    const c=describePlot(raw).step;
    assert.equal(c.task,task);
    assert.deepEqual(offers(c,pool),[]);
  }
  const negative=describePlot("ბალახი არ მაინტერესებს").step;
  assert.equal(negative.cover,undefined);
  assert.ok(!paths(negative).includes("brush"));
  const c=describePlot("კახეთში 5 სოტკა მიწა მაქვს, ბოსტანი, 600 ლარიდან 900-მდე").step;
  assert.equal(c.area?.sqm,500);
  const link=plotLink(c);
  assert.doesNotMatch(decodeURIComponent(link),/კახეთ|ბოსტან/);
  assert.deepEqual(readSelection(new URL(link,"https://example.org").hash),c);
  assert.equal(readSelection("#selection?goal=hacked&budget=secret"),null);
});

test("first tillage changes the order even when a width limit already excludes every mini",()=>{
  const a={...initialPlot,plot:"open" as const,span:"18",width:"100",budget:"1500",depth:"20"};
  const facts=plotFacts(products);
  const worked=recommend(facts,{...a,soil:"worked"})!;
  const first=recommend(facts,{...a,soil:"first"})!;
  assert.equal(worked.matches.length,first.matches.length);
  assert.equal(worked.picks[0].model.id,"at-8605");
  assert.equal(first.picks[0].model.id,"at-8610");
  assert.ok(first.picks.every(p=>p.model.horsepower!>=9 && p.model.weight!>84));
});

test("the first card has the engine's actual reason, differences only use its price",()=>{
  const step=describePlot("2000₾").step;
  const cards=offers(step,pool);
  const engine=recommend(plotFacts(products),measurements(step))!;
  assert.deepEqual(cards.map(c=>c.reasons),engine.picks.map(p=>p.reasons));
  assert.deepEqual(cards[0].reasons,["width"]);
  assert.equal(cards[0].model?.checkWidth,true);
  assert.deepEqual(cards.map(c=>priceDifference(c.model!,cards[0].model!)),
    [undefined,"575 ₾-ით იაფი","724 ₾-ით მეტი"]);
  const range=offers(describePlot("1500–2000₾").step,pool);
  assert.ok(range.length>=2);
  assert.ok(range[1].model!.horsepower!>range[0].model!.horsepower!);
  assert.ok(range[1].model!.weight!<range[0].model!.weight!);
  assert.deepEqual(range[1].reasons,["power"]);
});

test("row spacing alone is never a width, even if passed as a computed strip",()=>{
  const partial=describePlot("რიგებს შორის 150 სმ").step;
  assert.deepEqual(offers(partial,pool,undefined,150),[]);
  assert.deepEqual(offers(partial,pool,undefined,150,true),[]);
  assert.equal(minimumPrice(partial,pool,150),null);
  assert.equal(offers({...partial,margin:"0"},pool)[0].width,140);
  assert.equal(offers({...partial,margin:"45"},pool,undefined,150)[0].width,60);
  assert.equal(offers({...partial,margin:"75"},pool,undefined,150).length,0);
  for(const text of ["თითო მხარეს 10","თითოეულ მხარეს ათი","თითო მხარეს 0.1 მ","თითო მხარეს 10 სმ"]) {
    assert.equal(understandPlot(text).fields.margin,"10",text);
  }
  for(const text of ["თითო მხარეს 10 ლარი","თითო მხარეს -10","თითო მხარეს 10-20","თითო მხარეს 10/20","10"]) {
    assert.equal(understandPlot(text).fields.margin,undefined,text);
  }
});

test("ploughing is distinct from worked soil, plough compatibility is not inferred from width",()=>{
  for(const raw of ["ხვნა","მიწის მოხვნა","მიწა უნდა მოვხნა","გუთანი მჭირდება","პირველი ხვნა","გუთნით მინდა მუშაობა"]) {
    const {step}=describePlot(raw);
    assert.ok(step.plow,raw);
    assert.equal(soilComparison({...step,area:{sqm:3000,label:"30 სოტკა"}},offers(step,pool)),undefined);
    const all=offers(step,pool,undefined,null,true);
    assert.ok(all.length && !all.some(x=>x.model?.mini),raw);
    assert.deepEqual(offers({...step,goal:"rows",width:"40"},pool),[]);
  }
  for(const raw of ["უკვე მოვხანი","მოხნულია","ხვნა არ მინდა","არ მინდა გუთანი","გუთნის გარეშე"]) {
    assert.ok(!describePlot(raw).step.plow,raw);
  }
});

test("limits don't promote the cheapest weak comparison or turn a budget into a spending target",()=>{
  const models=plotFacts(products);
  for(const t of ["თიხნარი მიწა","ძლიერი მოტობლოკი მინდა","9 ჰა მიწის დამუშავება","20 სოტკა დაუმუშავებელი","მიწის მოხვნა"]) {
    const a=measurements(describePlot(t).step);
    const r=recommend(models,a)!;
    assert.ok(r.picks.length>=2 && r.picks.every(p=>!p.model.mini && p.model.weight!>84 && p.model.horsepower!>7));
    assert.ok(r.picks[0].model.budget!<5300);
    assert.deepEqual(recommend(models,{...a,budget:"7000"})!.picks,r.picks);
    const limited=recommend(models,{...a,budget:"1500"})!;
    assert.ok(limited.picks.length && limited.picks.every(p=>p.model.budget!<=1500 && p.model.horsepower!>=9));
    assert.deepEqual(recommend(models,{...a,budget:"700"})!.picks,[]);
  }
});
