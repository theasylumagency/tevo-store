import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog, Product } from "../src/lib/catalog/types";
import { createSearchIndex } from "../src/lib/catalog/search";
import { budgetThresholds, canAddEquipment, equipmentOptions, equipmentResult, readBudget, workGroups } from "../src/lib/decisions/mega-panel";
import { getDecisionTask } from "../src/lib/decisions/tasks";
const catalog=JSON.parse(readFileSync(new URL("../data/catalog.json",import.meta.url),"utf8")) as Catalog;
const base=catalog.products[0];
const item=(id:string,extra:Partial<Product>={}):Product=>({...base,id,slug:id,name:id,visible:true,brand:"agri",model:"M-"+id,relations:[],compatibility:null,...extra});

test("work browsing uses real counts, price filters and ownership responses",()=>{
  const data={...catalog,products:[
    item("low",{product_type:"MOTOBLOCK",price:{currency:"GEL",base:100,promo:80}}),
    item("high",{product_type:"MOTOBLOCK",price:{currency:"GEL",base:200,promo:null}}),
    item("unknown",{product_type:"MOTOBLOCK",price:{currency:"GEL",base:null,promo:null}}),
    item("hidden",{product_type:"MOTOBLOCK",visible:false}),
    item("attachment",{product_type:"AGRI_ATTACHMENT",price:{currency:"GEL",base:50,promo:null}}),
  ]};
  const index=createSearchIndex(data);
  const soil=getDecisionTask("soil")!;
  const groups=workGroups(soil,index,"machine",100);
  assert.equal(groups.length,1);
  assert.equal(groups[0].role,"machine");
  assert.equal(groups[0].groups[0].count,1);
  assert.equal(groups[0].groups[0].unknown,1);
  assert.match(groups[0].groups[0].href,/price_to=100$/);
  assert.equal(workGroups(soil,index,"machine",null)[0].groups[0].count,3);
  assert.equal(groups[0].groups[0].previews[0].id,"low");
  assert.equal(workGroups(soil,index,"all",0)[0].groups[0].count,3,"budget is machinery-only");
  assert.ok(budgetThresholds(soil,index).every(n=>n>0));
  assert.ok(workGroups(soil,index,"existing",null).every(r=>r.role!=="machine"));
  assert.equal(readBudget(""),null);assert.equal(readBudget("100,50"),100.5);assert.equal(readBudget("0"),0);assert.equal(readBudget("-1"),undefined);assert.equal(readBudget("1.234"),undefined);
});

test("equipment resolves only exact public model relations, never a brand or same-size guess",()=>{
  const machine=item("machine",{product_type:"MOTOBLOCK",relations:[
    {type:"accessory",product_id:"related"},
    {type:"same_size",product_id:"size"},
    {type:"fits",product_id:"reverse"},
    {type:"accessory",product_id:"explicit"},
  ]});
  const products=[machine,
    item("explicit",{product_type:"AGRI_ATTACHMENT",relations:[{type:"fits",product_id:"machine",reason:"წყაროს კავშირი"}]}),
    item("related",{product_type:"SPARE_PART"}),
    item("size",{product_type:"TIRE"}),
    item("reverse",{product_type:"SPARE_PART"}),
    item("broad",{product_type:"SPARE_PART",compatibility:{product_types:["MOTOBLOCK"],brands:["agri"]}}),
    item("hidden",{product_type:"SPARE_PART",visible:false,relations:[{type:"fits",product_id:"machine"}]}),
    item("other-machine",{product_type:"MOTOBLOCK",relations:[{type:"fits",product_id:"machine"}]}),
  ];
  const data={...catalog,products};
  const result=equipmentResult(data,"machine")!;
  assert.deepEqual(result.candidates.map(c=>[c.id,c.evidence]),[["explicit","fits"],["size","same_size"],["related","related"]]);
  assert.equal(result.candidates[0].reason,"წყაროს კავშირი");
  assert.equal(equipmentResult(data,"hidden"),null);
  assert.equal(equipmentResult(data,"broad"),null);
  assert.equal(equipmentResult(data,"unknown"),null);
  assert.deepEqual(equipmentOptions(createSearchIndex(data)).map(p=>p.id).sort(),["machine","other-machine"]);
  assert.equal(equipmentResult({...data,products:[{...machine,relations:[]}]},"machine")?.candidates.length,0);
});

test("quick add requires explicit model fit, positive known price and available stock",()=>{
  const fit={evidence:"fits" as const,price:120,availability:"in_stock" as const};
  assert.ok(canAddEquipment(fit));
  assert.ok(canAddEquipment({...fit,availability:"low_stock"}));
  for(const evidence of ["related","same_size"] as const)assert.ok(!canAddEquipment({...fit,evidence}));
  for(const availability of ["confirm_with_store","out_of_stock"] as const)assert.ok(!canAddEquipment({...fit,availability}));
  for(const price of [null,0,-1,Infinity])assert.ok(!canAddEquipment({...fit,price}));
});
test("equipment result preserves published price and stock, no invented photo",()=>{
  const machine=item("model",{product_type:"MOTOBLOCK"});
  const part=item("part",{product_type:"SPARE_PART",price:{currency:"GEL",base:100,promo:90},availability:{status:"low_stock"},relations:[{type:"fits",product_id:"model"}]});
  const result=equipmentResult({...catalog,products:[machine,part]},"model")!;
  assert.equal(result.candidates[0].price,90);
  assert.equal(result.candidates[0].availability,"low_stock");
  assert.equal(result.candidates[0].image,null);
  assert.ok(canAddEquipment(result.candidates[0]));
});

test("reviewed fields explain parameter matches, while quick purchase requires explicit fit",()=>{
  const facts={kind:"part" as const,engine:null,tire:"5.00-12",axle:null};
  const machine=item("machine",{product_type:"MOTOBLOCK",reviewed_fitment:{...facts,kind:"model",engine:"170F"}});
  const tire=item("wheel",{product_type:"TIRE",reviewed_fitment:facts});
  const engine=item("engine",{product_type:"ENGINE",reviewed_fitment:{...facts,engine:"170F",tire:null}});
  const conflict=item("wrong",{product_type:"ENGINE",reviewed_fitment:{...facts,engine:"177F"}});
  const explicit=item("plow",{product_type:"AGRI_ATTACHMENT",relations:[{type:"fits",product_id:"machine"}]});
  const result=equipmentResult({...catalog,products:[machine,tire,engine,conflict,explicit]},"machine")!;
  assert.deepEqual(result.candidates.map(c=>[c.id,c.evidence]),[["plow","fits"],["wheel","same_size"],["engine","parameter"]]);
  assert.match(result.candidates[2].reason!,/170F/);
  assert.equal(canAddEquipment({...result.candidates[2],price:50,availability:"in_stock"}),false);
});
