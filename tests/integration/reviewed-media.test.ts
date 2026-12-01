import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { Catalog } from "../../src/lib/catalog/types";
import { validateImport } from "../../src/lib/catalog/publication";
import { materializeReviewedGalleries, readReviewedPhoto, ensureReviewedPhoto, prefetchCanonicalGalleries } from "../../src/lib/khidi/reviewed-media";

test("verified reviewed galleries switch only when complete, preserve other updates and avoid re-downloading", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "reviewed-media-"));
  const priorDir = process.env.REVIEWED_MEDIA_DIR;
  process.env.REVIEWED_MEDIA_DIR = dir;
  t.after(async () => {
    if (priorDir === undefined) delete process.env.REVIEWED_MEDIA_DIR;
    else process.env.REVIEWED_MEDIA_DIR = priorDir;
    await rm(dir, { recursive: true, force: true });
  });
  const makePhoto = async (color: string) => {
    const bytes = await sharp({ create: { width: 12, height: 12, channels: 3, background: color } }).webp().toBuffer();
    return { bytes, digest: createHash("sha256").update(bytes).digest("hex") };
  };
  const first = await makePhoto("#123456"), second = await makePhoto("#fedcba");
  const data: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  data.source = { kind: "khidi_api", mode: "showcase", orders: "staff_reservation" };
  data.products = data.products.filter(p => p.visible).slice(0, 1);
  const prior = structuredClone(data);
  const product = data.products[0];
  product.description = "New reviewed description";
  product.photo_selection_pending = true;
  product.reviewed_gallery = [
    { file: "reviewed/" + first.digest + ".webp", role: "main", position: 1, status: "editorial_illustration" },
    { file: "reviewed/" + second.digest + ".webp", role: "gallery", position: 2 }
  ];
  validateImport(data);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls: string[] = [];
  let broken = true;
  const loader = async (id: string, digest: string) => {
    assert.equal(id, product.id);
    calls.push(digest);
    const bytes = digest === first.digest || broken ? first.bytes : second.bytes;
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp" } });
  };
  const partial = await materializeReviewedGalleries(data, prior, loader);
  assert.deepEqual(partial.products[0].media, prior.products[0].media);
  assert.equal(partial.products[0].photo_selection_pending, true);
  assert.equal(partial.products[0].description, product.description);
  assert.equal(partial.products[0].reviewed_gallery, undefined);
  assert.equal(await readReviewedPhoto(second.digest + ".webp"), null);
  assert.ok(await readReviewedPhoto(first.digest + ".webp"));
  broken = false;
  now += 100_000;
  const complete = await materializeReviewedGalleries(data, partial, loader);
  assert.deepEqual(complete.products[0].media, product.reviewed_gallery);
  assert.equal(complete.products[0].photo_selection_pending, false);
  assert.equal(complete.products[0].reviewed_gallery, undefined);
  assert.deepEqual(await materializeReviewedGalleries(data, complete, loader), complete);
  assert.equal(calls.filter(x => x === first.digest).length, 1);
  assert.equal(calls.filter(x => x === second.digest).length, 2);
  await assert.rejects(ensureReviewedPhoto("../escape", async () => { throw new Error("must not fetch"); }));
  const removed = structuredClone(data);
  removed.products[0].reviewed_gallery = undefined;
  removed.products[0].photo_selection_pending = false;
  removed.products[0].media = [];
  assert.deepEqual((await materializeReviewedGalleries(removed, complete, loader)).products[0].media, []);
  const unsafe = structuredClone(data);
  unsafe.products[0].reviewed_gallery![0].file = "https://example.com/private.webp";
  assert.throws(() => validateImport(unsafe));
});


test("canonical prefetch stores verified high-resolution bytes separately without changing the catalog", async t => {
  const dir = await mkdtemp(path.join(tmpdir(),"canonical-media-"));
  const prior = process.env.REVIEWED_MEDIA_DIR;
  process.env.REVIEWED_MEDIA_DIR = dir;
  t.after(async()=>{if(prior===undefined)delete process.env.REVIEWED_MEDIA_DIR;else process.env.REVIEWED_MEDIA_DIR=prior;await rm(dir,{recursive:true,force:true});});
  const bytes = await sharp({create:{width:1600,height:1600,channels:3,background:"#bca980"}}).webp().toBuffer();
  const digest = createHash("sha256").update(bytes).digest("hex");
  const data: Catalog=JSON.parse(await readFile("data/catalog.json","utf8"));
  data.products=data.products.filter(p=>p.visible).slice(0,1);
  const p=data.products[0]; p.id="p-"+"c".repeat(32); p.legacy_wp_id=null;
  p.canonical_gallery=[{file:"canonical/"+digest+".webp",role:"main",position:1,width:1600}];
  const snapshot=structuredClone(data);
  let downloads=0;
  const load=async(id:string,hash:string)=>{assert.equal(id,p.id);assert.equal(hash,digest);downloads++;return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/webp"}});};
  assert.equal(await prefetchCanonicalGalleries(data,load),1);
  assert.deepEqual(await readReviewedPhoto(digest+".webp","canonical"),bytes);
  assert.equal(await readReviewedPhoto(digest+".webp"),null);
  assert.equal(await prefetchCanonicalGalleries(data,load),0);
  assert.equal(downloads,1);
  assert.deepEqual(data,snapshot);
});

test("a full batch of unavailable canonical photos cannot block later files", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "canonical-queue-"));
  const previousDir = process.env.REVIEWED_MEDIA_DIR;
  process.env.REVIEWED_MEDIA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.REVIEWED_MEDIA_DIR;
    else process.env.REVIEWED_MEDIA_DIR = previousDir;
    await rm(dir, { recursive: true, force: true });
  });
  const data: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  const bytes = await sharp({ create: { width: 400, height: 400, channels: 3, background: "green" } }).webp().toBuffer();
  const available = createHash("sha256").update(bytes).digest("hex");
  const unavailable = Array.from({ length: 6 }, (_, i) => createHash("sha256").update("offline-" + i).digest("hex"));
  data.products = data.products.filter(p => p.visible).slice(0, 7);
  data.products.forEach((product, i) => {
    product.canonical_gallery = [{ file: "canonical/" + (unavailable[i] ?? available) + ".webp", role: "main", position: 1, width: 400 }];
  });
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const attempts: string[] = [];
  const load = async (_id: string, digest: string) => {
    attempts.push(digest);
    return digest === available
      ? new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp" } })
      : new Response(null, { status: 503 });
  };
  assert.equal(await prefetchCanonicalGalleries(data, load), 0);
  assert.deepEqual(attempts.sort(), [...unavailable].sort());
  now += 5 * 60_000;
  attempts.length = 0;
  assert.equal(await prefetchCanonicalGalleries(data, load), 1);
  assert.ok(attempts.length <= 6);
  assert.deepEqual(await readReviewedPhoto(available + ".webp", "canonical"), bytes);
});
