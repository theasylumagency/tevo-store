import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog, Product } from "../src/lib/catalog/types";
import { createSearchIndex } from "../src/lib/catalog/search";
import { equipmentOptions } from "../src/lib/decisions/mega-panel";
import { machineMenu } from "../src/presentations/agrotrade/selection";
import { adjustments, highlights, initialPlot, limits, passes, plotFacts, plotHref, readPlot, selectPlot } from "../src/presentations/agrotrade/soil";

const catalog: Catalog = JSON.parse(readFileSync("data/catalog.json","utf8"));
const facts = plotFacts(catalog.products);
const mini = catalog.products.find(p=>p.id==="at-8425")!;
const example = { ...initialPlot, width:"70", depth:"20", budget:"1500" };

test("working span uses the upper end of the range in cm, including the boundary",()=>{
  const models = plotFacts([mini]);
  assert.equal(models[0].width,40);
  assert.equal(selectPlot(models,{...initialPlot,width:"39,9"})?.length,0);
  assert.equal(selectPlot(models,{...initialPlot,width:"40",depth:"15",budget:"549"})?.length,1);
  assert.equal(selectPlot(models,{...initialPlot,width:"40",depth:"15.1"})?.length,0);
  assert.equal(selectPlot(models,{...initialPlot,plot:"open",width:"41"})?.length,0);
});

test("rows and open fields sort by distance from the relevant width limit",()=>{
  const result = selectPlot(facts,example)!;
  assert.ok(result.length>=2);
  assert.ok(result.every(m=>m.width!<=70 && m.depth!>=20 && m.budget!<=1500));
  assert.equal(result[0].width,60);
  const open = selectPlot(facts,{...initialPlot,plot:"open",width:"100"})!;
  assert.equal(open[0].width,105);
  assert.ok(open.every(m=>m.width!>=100));
  assert.deepEqual(selectPlot(facts,{...example,soil:"first"}),result);
  assert.equal(selectPlot(facts,{...example,budget:"100"})?.length,0);
});

test("unknown values, disputed legacy widths and unavailable inventory never masquerade as matches",()=>{
  for (const id of ["at-7172","at-7514"]) assert.equal(facts.find(m=>m.id===id)?.width,null);
  const stale = catalog.products.find(p=>p.id==="at-7172")!;
  const fixed = {...stale,specs:stale.specs.map(s=>s.key==="working_width_cm"?{...s,num:120,value:"120"}:s)};
  assert.equal(plotFacts([fixed])[0].width,120);
  const sold: Product = {...mini,availability:{...mini.availability,status:"out_of_stock"}};
  assert.deepEqual(plotFacts([sold,{...mini,visible:false},{...mini,product_type:"TIRE"}]),[]);
  const noUnits = {...mini,specs:mini.specs.map(s=>({...s,unit:"mm"}))};
  assert.equal(selectPlot(plotFacts([noUnits]),initialPlot)?.length,0);
  const unpriced = {...mini,price:{...mini.price,base:null,promo:null}};
  assert.equal(selectPlot(plotFacts([unpriced]),{...initialPlot,budget:"900"})?.length,0);
  const reduced = {...mini,price:{...mini.price,promo:430}};
  assert.equal(selectPlot(plotFacts([reduced]),{...initialPlot,budget:"435"})?.length,1);
});

test("invalid numbers do not relax constraints and plot parameters round trip",()=>{
  assert.deepEqual(readPlot(example),example);
  assert.equal(limits({...example,budget:"1 500"})?.budget,1500);
  assert.equal(readPlot({price_to:"1200"}),null);
  assert.equal(limits(readPlot({plot:"open",width:["70","50"]})!),null);
  for(const width of ["0","-10","3e2","30x","Infinity","50.001"]) assert.equal(selectPlot(facts,{...initialPlot,width}),null);
});

test("duplicate machine names have consistent variants across the chooser and saved machine links",()=>{
  const options=equipmentOptions(createSearchIndex(catalog));
  const saved=machineMenu(catalog.products,catalog.source.kind);
  for(const [id,litres] of [["at-8816","4"],["at-8785","5"]]){
    const expected="მოტობლოკი Buffalo 170F · საწვავის ავზი "+litres+" ლ";
    assert.equal(options.find(p=>p.id===id)?.name,expected);
    assert.equal(saved.find(p=>p.id===id)?.name,expected);
  }
  assert.equal(options.find(p=>p.id==="at-8366")?.name,"მოტობლოკი AGRI 170F");
});

test("row spacing requires an explicit margin and preserves decimal constraints across share links",()=>{
  const measured = {...example,width:"",spacing:"90",margin:"10"};
  assert.equal(limits(measured)?.width,70);
  assert.deepEqual(selectPlot(facts,measured),selectPlot(facts,example));
  const saved = new URL(plotHref(measured),"https://example.org");
  assert.deepEqual(readPlot(Object.fromEntries(saved.searchParams)),measured);
  assert.equal(limits({...measured,spacing:"42,2",margin:"0.1"})?.width,42);
  assert.equal(limits({...measured,margin:"0"})?.width,90);
  for (const override of [{spacing:""}, {margin:""}, {spacing:"20"}, {margin:"46"}, {margin:"-1"},
    {width:"100"}, {span:"4"}, {plot:"open" as const}]) {
    assert.equal(selectPlot(facts,{...measured,...override}),null);
  }
});

test("shortlist explains price, working width and weight without repeating a model",()=>{
  const result = selectPlot(facts,example)!;
  const picks = highlights(result,limits(example)!,"rows");
  assert.deepEqual(picks.map(p=>[p.model.id,p.reasons]),[
    ["at-8763",["width"]],["at-8773",["price"]],["at-8777",["weight"]],
  ]);
  assert.equal(picks[0].model.width,60);
  assert.equal(picks[2].model.weight,24);
  assert.equal(picks[1].model.weight,28);
  assert.equal(picks[1].model.budget,550);
  assert.equal(picks[2].model.budget,580);
  const one = highlights(result.slice(0,1),limits(example)!,"rows");
  assert.deepEqual(one.map(p=>p.reasons),[["price","width","weight"]]);
  const noData = highlights(result.map(m=>({...m,weight:null,budget:null})),limits(example)!,"rows");
  assert.deepEqual(noData.map(p=>p.reasons),[["width"]]);
  assert.ok(!highlights(result,limits(initialPlot)!,"rows").some(h=>h.reasons.includes("width")));
});

test("open field pass estimates round up in centimetres, and prefer the lower price for equal pass counts",()=>{
  assert.equal(passes(18,140),13);
  assert.equal(passes(18,120),15);
  assert.equal(passes(4.2,42),10);
  assert.equal(passes(4.21,42),11);
  assert.equal(passes(0.2,42),1);
  const open = {...initialPlot,plot:"open" as const,span:"18",budget:"1500"};
  assert.equal(selectPlot(facts,{...open,span:"0.29"})?.length,0);
  const narrow = selectPlot(facts,{...open,span:"0,42"})!;
  assert.ok(narrow.length>0 && narrow.every(m=>m.width!<=42));
  assert.equal(selectPlot(facts,{...open,width:"100"})?.[0].budget,975);
  const picks = highlights(selectPlot(facts,open)!,limits(open)!,"open");
  assert.equal(picks.find(p=>p.reasons.includes("passes"))?.model.budget,975);
  const tied = [{id:"a",weight:30,width:140,budget:900,depth:20},{id:"b",weight:20,width:130,budget:700,depth:20}];
  assert.equal(highlights(tied,{...limits(open)!,span:2.6},"open")[0].model.id,"b");
  assert.deepEqual(highlights(tied,{...limits(open)!,span:2.6},"open")[0].reasons,["price","passes","weight"]);
});

test("zero matches suggest a minimal, explicit one-field change, never increasing the width between rows",()=>{
  const measured = {...example,width:"",spacing:"90",margin:"10",budget:"100"};
  const options = adjustments(facts,measured);
  assert.equal(options.length,1);
  assert.deepEqual(options[0],{key:"budget",target:550,count:1,next:{...measured,budget:"550"}});
  assert.deepEqual(adjustments(facts,{...measured,spacing:"45"}),[]);
  assert.deepEqual(adjustments(facts,example),[]);
  const deep = adjustments(facts,{...example,depth:"39"});
  assert.equal(deep.find(o=>o.key==="depth")?.target,27);
  const open = adjustments(facts,{...initialPlot,plot:"open",width:"200",span:"8"});
  assert.equal(open[0].target,140);
  assert.equal(open[0].next.span,"8");
  assert.ok(open.every(o=>selectPlot(facts,o.next)?.length===o.count));
});
