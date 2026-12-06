import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog, Product } from "../src/lib/catalog/types";
import { initialHome, newRodoGroup, normalizeHome } from "../src/lib/homepage/model";
import { effectiveRodoGroups, selectRodoClosingGroups, selectRodoGroups } from "../src/lib/homepage/rodo-groups";
import { parseHome } from "../src/lib/homepage/validation";

const source: Catalog = JSON.parse(readFileSync("data/catalog.json","utf8"));
const motor = source.products.find(p=>p.product_type==="MOTOBLOCK")!;
const atv = source.products.find(p=>p.product_type==="ATV")!;
function product(p: Product, id: string): Product { return {...p,id,visible:true,price:{currency:"GEL",base:null,promo:null},availability:{status:"confirm_with_store"}}; }
const catalog: Catalog = {...source,products:[...Array.from({length:6},(_,i)=>product(motor,"at-"+(100+i))),...Array.from({length:3},(_,i)=>product(atv,"at-"+(200+i)))]};

test("legacy/default selection is one browseable motoblock shelf, not a popularity claim",()=>{
  const doc=initialHome();
  const views=selectRodoGroups(doc,catalog,[]);
  assert.equal(views.length,1);assert.equal(views[0].products.length,4);
  assert.ok(views[0].products.every(p=>p.product_type==="MOTOBLOCK" && p.price.base===null));
  assert.equal(views[0].source,"type");
  assert.equal(effectiveRodoGroups(normalizeHome({picks:{...doc.picks,type:"ATV"}}))[0].value,"ATV");
});
test("ordered groups deduplicate, cap at four, and skip unavailable sales data",()=>{
  const doc=initialHome();
  doc.rodoGroups=[newRodoGroup("a"),newRodoGroup("b"),newRodoGroup("c","ATV"),{...newRodoGroup("d"),source:"sales"}];
  const result=selectRodoGroups(parseHome(doc),catalog,[]);
  assert.deepEqual(result.map(g=>g.products.length),[4,2,3]);
  assert.equal(new Set(result.flatMap(g=>g.products.map(p=>p.id))).size,9);
  assert.ok(!result.some(g=>g.source==="sales"));
  assert.throws(()=>parseHome({...doc,rodoGroups:[newRodoGroup("a"),newRodoGroup("a")]}));
});
test("missing selections fall back honestly; no catalog products are invented",()=>{
  const doc=initialHome();doc.rodoGroups=[{...newRodoGroup("sales"),source:"sales",title:"ყველაზე გაყიდვადი"}];
  assert.equal(selectRodoGroups(doc,catalog,[])[0].fallback,true);
  assert.equal(selectRodoGroups(doc,{...catalog,products:[]},[])[0].products.length,0);
});

test("closing shelf: extra configured groups take the slot, otherwise ATVs without repeating the opening shelf",()=>{
  const doc=initialHome();
  const opening=selectRodoGroups(doc,catalog,[]);
  const closing=selectRodoClosingGroups(doc,catalog,opening);
  assert.equal(closing.length,1);
  assert.ok(closing[0].products.length>0 && closing[0].products.every(p=>p.product_type==="ATV"));
  assert.ok(!closing[0].products.some(p=>opening[0].products.includes(p)));
  doc.rodoGroups=[newRodoGroup("a"),newRodoGroup("b")];
  const configured=selectRodoGroups(parseHome(doc),catalog,[]);
  assert.deepEqual(selectRodoClosingGroups(doc,catalog,configured).map(g=>g.id),["b"]);
  const noAtv:Catalog={...catalog,products:catalog.products.filter(p=>p.product_type!=="ATV")};
  assert.deepEqual(selectRodoClosingGroups(initialHome(),noAtv,selectRodoGroups(initialHome(),noAtv,[])),[]);
});

test("shelf links open the matching listing and preserve price order", () => {
  const doc = initialHome();
  const group = newRodoGroup("motors");
  doc.rodoGroups = [{ ...group, sort: "price_desc" }];
  const typePath = "/catalog/" + motor.category.toLowerCase().replaceAll("_", "-") + "/motoblock";
  assert.equal(selectRodoGroups(doc, catalog, [])[0].href, typePath + "?sort=price_desc");

  doc.rodoGroups = [{ ...group, source: "manual", ids: [motor.id] }];
  assert.equal(selectRodoGroups(doc, source, [])[0].href, null);
  doc.rodoGroups = [{ ...group, source: "sales" }];
  assert.equal(selectRodoGroups(doc, catalog, [catalog.products[0].id])[0].href, null);
});
