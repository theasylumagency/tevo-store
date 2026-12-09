import { pickupId,tariffFixture } from "../fixtures/delivery-tariff";
import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { getDb, schema } from "../../src/db";
import { seal } from "../../src/lib/khidi/credentials";
import { activatePairedCanonical, readPairedShowcase, readPairedCanonicalCatalog, readPairedCanonicalPhoto } from "../../src/lib/khidi/showcase";
import { prefetchCanonicalGalleries } from "../../src/lib/khidi/reviewed-media";
import { importCatalog } from "../../src/lib/catalog/editorial";
import { readPublication } from "../../src/lib/catalog/published";
import { createOrder } from "../../src/lib/orders/service";
import { GET as canonicalPhoto } from "../../src/app/media/canonical/[file]/route";
import type { Catalog, Product } from "../../src/lib/catalog/types";

test("paired hybrid publication requires complete media, preserves IDs, accepts mixed checkout, and never revives legacy",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"hybrid-media-"));
  Object.assign(process.env,{STORE_ID:"rodo",DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",
    SESSION_SECRET:"local-hybrid-fixture",REVIEWED_MEDIA_DIR:dir});
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const db=await getDb(), before=await readPublication();
  const binding=randomUUID(),bearer="local-hybrid-test-bearer",storeKey="store-42";
  await db.insert(schema.khidiConnections).values({storeId:"rodo",active:{id:binding,storeKey,
    sealedBearer:seal(bearer,"rodo",binding+":bearer")}});
  const base:Catalog=JSON.parse(await readFile("data/catalog.json","utf8"));
  const legacy=base.products.filter(p=>p.visible).slice(0,2).map(p=>({...p,
    price:{currency:"GEL" as const,base:100,promo:null},
    availability:{status:"in_stock" as const,available_to_sell:4},relations:[],editorial_links:[]}));
  const photo=await sharp({create:{width:800,height:800,channels:3,background:"#ccbbaa"}}).webp().toBuffer();
  const digest=createHash("sha256").update(photo).digest("hex");
  const file="canonical/"+digest+".webp", nativeId="p-"+"a".repeat(32);
  const mapped:Product={...legacy[0],description:"Canonical mapped",canonical_gallery:[{file,role:"main",position:1,width:800}],
    editorial_links:[{kind:"compare",product_id:nativeId}]};
  const native:Product={...mapped,id:nativeId,legacy_wp_id:null,slug:"native-fixture-product",name:"Native fixture",editorial_links:[]};
  const publicPhoto = () => canonicalPhoto(new Request("https://example.test/media/" + file),
    { params: Promise.resolve({ file: digest + ".webp" }) });
  const activated: string[] = [];
  let withdrawn = false, regress = false;
  let reserved:unknown=null;
  const fulfillment=randomUUID();
  const endpoint="https://api.khidi.app/api/v1/storefront/"+storeKey;
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    if(String(url).endsWith("?delivery=tariff")) return Response.json(tariffFixture());
    assert.equal(new Headers(init.headers).get("Authorization"),"Bearer "+bearer);
    assert.equal(init.redirect,"error");
    if(url===endpoint+"/catalog") return Response.json({...base,source:{kind:"khidi_api"},
      products:[mapped,native].filter(p=>!(withdrawn&&p.id===mapped.id)).map(p=>({...p,canonical_active:activated.includes(p.id)}))});
    if(url.startsWith(endpoint+"/catalog?")) {
      assert.ok(url.endsWith("&photo="+digest));
      return new Response(new Uint8Array(photo),{headers:{"Content-Type":"image/webp"}});
    }
    if(url===endpoint+"/showcase?mode=hybrid") {
      const ids=regress?[]:activated;
      const canonical=[mapped,native].filter(p=>ids.includes(p.id)&&!(withdrawn&&p.id===mapped.id))
        .map(p=>({...p,catalog_origin:"canonical",canonical_active:true,media:p.canonical_gallery}));
      return Response.json({...base,source:{kind:"khidi_api",mode:"showcase",orders:"staff_reservation",
        transition:"canonical_v1",canonical_activated_ids:ids},products:[...legacy.filter(p=>!ids.includes(p.id)),...canonical]});
    }
    assert.equal(url,endpoint+"/showcase");
    const body=JSON.parse(String(init.body));
    if(body.action==="activate_canonical") {
      assert.deepEqual(body.gallery,[file]);
      assert.ok([mapped.id,nativeId].includes(body.productId));
      if(!activated.includes(body.productId)) activated.push(body.productId);
      return Response.json({activated:true});
    }
    if(body.action==="reserve") {reserved=body.items;return Response.json({status:"REQUESTED",fulfillmentRequestId:fulfillment});}
    if(body.action==="status") return Response.json({status:"REQUESTED"});
    throw new Error("Unexpected action");
  });
  const selected=await readPairedShowcase();
  assert.equal(await importCatalog({digest:selected.input.digest,version:before.generated_at,binding}),true);
  const prior=await readPublication();
  assert.equal(prior.products.length,2);
  assert.equal(await activatePairedCanonical(binding,storeKey,mapped),false);
  assert.deepEqual(activated,[]);
  const candidate=await readPairedCanonicalCatalog();
  assert.equal(await prefetchCanonicalGalleries(candidate.input.source,
    (id,hash)=>readPairedCanonicalPhoto(binding,storeKey,id,hash)),1);
  assert.deepEqual(await readPublication(),prior);
  assert.equal((await publicPhoto()).status,404);
  assert.equal(await activatePairedCanonical(binding,storeKey,mapped),true);
  assert.equal(await activatePairedCanonical(binding,storeKey,native),true);
  assert.equal(await importCatalog(undefined,true),true);
  const published=await readPublication();
  assert.equal(published.products.length,3);
  assert.deepEqual(published.products.find(p=>p.id===mapped.id)?.media,mapped.canonical_gallery);
  assert.equal(published.products.find(p=>p.id===mapped.id)?.slug,legacy[0].slug);
  assert.equal(published.products.find(p=>p.id===nativeId)?.catalog_origin,"canonical");
  assert.equal(published.products.find(p=>p.id===nativeId)?.canonical_gallery,undefined);
  assert.deepEqual(published.products.find(p=>p.id===mapped.id)?.editorial_links,mapped.editorial_links);
  const served = await publicPhoto();
  assert.equal(served.status,200);
  assert.deepEqual(Buffer.from(await served.arrayBuffer()),photo);
  assert.equal(await importCatalog(undefined,true),false);
  await createOrder({checkoutId:randomUUID(),items:[{productId:legacy[1].id,qty:1},{productId:nativeId,qty:1}],
    displayedPrices:{[legacy[1].id]:10000,[nativeId]:10000},name:"sample",phone:"599000000",
    paymentMethod:"cash",pickupId,deliveryMethod:"pickup",termsVersion:"test"});
  assert.deepEqual(reserved,[{productId:legacy[1].id,quantity:1,unitPrice:10000},{productId:nativeId,quantity:1,unitPrice:10000}]);
  withdrawn=true;
  assert.equal(await importCatalog(undefined,true),true);
  const after=await readPublication();
  assert.equal(after.products.some(p=>p.id===mapped.id),false);
  assert.equal(after.products.some(p=>p.id===nativeId),true);
  regress=true;
  await assert.rejects(importCatalog(undefined,true),/კანონიკური გადასვლის ისტორია/);
  assert.deepEqual(await readPublication(),after);
  regress=false;
  await rm(path.join(dir,"canonical",digest+".webp"));
  assert.equal(await importCatalog(undefined,true),true);
  assert.deepEqual((await readPublication()).products.map(p=>p.id),[legacy[1].id]);
  assert.equal((await publicPhoto()).status,404);
});
