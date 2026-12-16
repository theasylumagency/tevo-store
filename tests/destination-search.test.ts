import assert from "node:assert/strict";
import test from "node:test";
import { indexDestinations, searchDestinations, selectedCode } from "../src/components/cart/destination-search";
import { readDraft, releaseDraft, saveDestination, saveDraft } from "../src/components/cart/checkout-draft";
import type { Destination } from "../src/lib/delivery/tariff";

const localities:Destination[] = [
  {id:"a",name:"ოკამი",kind:"სოფელი",area:"ახალქალაქი",region:"სამცხე-ჯავახეთი",zone:"difficult"},
  {id:"b",name:"ოკამი",kind:"სოფელი",area:"კასპი",region:"შიდა ქართლი",zone:"near"},
  {id:"c",name:"კასპი",kind:"ქალაქი",area:"კასპი",region:"შიდა ქართლი",zone:"standard"},
  // Synthetic codes for search ambiguity and leading zeros, not a postal directory.
  {id:"d",name:"ადგილი",kind:"სოფელი",area:"ერთი",region:"გურია",unit:"ზედა",codes:["0123","0411"],zone:"standard"},
  {id:"e",name:"ადგილი",kind:"სოფელი",area:"ერთი",region:"გურია",unit:"ქვედა",codes:["0123"],zone:"near"},
];
const index = indexDestinations(localities);
const ids = (query:string) => searchDestinations(index,query).map(r=>r.id);

test("destination lookup retains homonyms and prioritizes exact names over area matches", () => {
  assert.deepEqual(ids("ოკამი"),["a","b"]);
  assert.deepEqual(ids("OKAMI kaspi"),["b"]);
  assert.deepEqual(ids("ოკამი, ახალქალაქი"),["a"]);
  assert.deepEqual(ids("კასპი"),["c","b"]);
  assert.deepEqual(ids("ოკამი გურია"),[]);
  assert.deepEqual(ids(""),[]);
});

test("postcodes narrow candidates and are never inferred from a locality or partial match", () => {
  assert.deepEqual(ids("0123"),["d","e"]);
  assert.deepEqual(ids("0123 ქვედა"),["e"]);
  assert.deepEqual(ids("0411 ქვედა"),[]);
  assert.deepEqual(ids("123"),[]);
  assert.deepEqual(ids("0123 კასპი"),[]);
  assert.equal(selectedCode(localities[3],"0411 ზედა"),"0411");
  for (const query of ["041","ადგილი","0123 0411","0000"]) assert.equal(selectedCode(localities[3],query),"");
});

test("cart selection survives re-quote and failed checkout, stays scoped, and clears on settlement", () => {
  const memory = new Map<string,string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{
    getItem:(key:string)=>memory.get(key) ?? null,
    setItem:(key:string,value:string)=>memory.set(key,value),
    removeItem:(key:string)=>memory.delete(key),
  }});
  try {
    saveDestination("a",null,"d","0411");
    const form = {elements:{namedItem:(key:string)=>key==="address"?{value:"ქუჩა 22"}:null}} as unknown as HTMLFormElement;
    saveDraft("a","attempt",form);
    assert.deepEqual(readDraft("b","attempt"),{});
    assert.deepEqual(readDraft("a","other"),{});
    releaseDraft("a","attempt",false);
    assert.equal(readDraft("a",null).postalCode,"0411");
    assert.equal(readDraft("a",null).destinationId,"d");
    saveDestination("a",null,"e","");
    assert.equal(readDraft("a",null).address,"ქუჩა 22");
    assert.equal(readDraft("a",null).postalCode,"");
    saveDraft("a","new",form);
    releaseDraft("a","new",true);
    assert.deepEqual(readDraft("a",null),{});
  } finally {
    if (previous) Object.defineProperty(globalThis,"sessionStorage",previous);
    else Reflect.deleteProperty(globalThis,"sessionStorage");
  }
});
