import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog, Product } from "../src/lib/catalog/types";
import { createSearchIndex } from "../src/lib/catalog/search";
import { equipmentOptions } from "../src/lib/decisions/mega-panel";
import { machineMenu } from "../src/presentations/agrotrade/selection";
import { initialPlot, limits, plotFacts, readPlot, selectPlot } from "../src/presentations/agrotrade/soil";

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
