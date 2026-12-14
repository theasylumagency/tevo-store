import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Catalog, Product } from "@/lib/catalog/types";

const filenamePattern = /^[a-f0-9]{64}\.webp$/;
const referencePattern = /^reviewed\/([a-f0-9]{64})\.webp$/;
type MediaKind = "reviewed" | "canonical";
const maxBytes = (kind: MediaKind) => (kind === "canonical" ? 8 : 4) * 1024 * 1024;
const maxSide = (kind: MediaKind) => kind === "canonical" ? 1600 : 960;
const directory = (kind: MediaKind = "reviewed") => {
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.REVIEWED_MEDIA_DIR ?? ".data/reviewed-media");
  return kind === "canonical" ? path.join(root,"canonical") : root;
};
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export async function readReviewedPhoto(filename: string, kind: MediaKind = "reviewed") {
  if (!filenamePattern.test(filename)) return null;
  try {
    const file = path.join(directory(kind), filename);
    const info = await stat(file);
    if (!info.isFile() || info.size > maxBytes(kind) || info.size < 12) return null;
    const bytes = await readFile(file);
    return hash(bytes) === filename.slice(0, 64) ? bytes : null;
  } catch { return null; }
}

export async function reviewedMediaFiles(kind: MediaKind = "reviewed") {
  try { return (await readdir(directory(kind))).filter(file => filenamePattern.test(file)).map(file => kind + "/" + file); }
  catch { return []; }
}

async function boundedBody(response: Response, maximumBytes: number) {
  if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/webp") throw new Error("Photo unavailable");
  const size = Number(response.headers.get("content-length") ?? 0);
  if (!Number.isFinite(size) || size < 0 || size > maximumBytes || !response.body) throw new Error("Photo too large or absent");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > maximumBytes) { await reader.cancel(); throw new Error("Photo too large"); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, bytes);
}

async function downloadReviewedPhoto(digest: string, load: () => Promise<Response>, kind: MediaKind) {
  const filename = digest + ".webp";
  if (!filenamePattern.test(filename)) throw new Error("Invalid photo digest");
  if (await readReviewedPhoto(filename, kind)) return true;
  const bytes = await boundedBody(await load(),maxBytes(kind));
  if (hash(bytes) !== digest || bytes.toString("ascii",0,4) !== "RIFF" || bytes.toString("ascii",8,12) !== "WEBP") {
    throw new Error("Photo integrity mismatch");
  }
  const { default: sharp } = await import("sharp");
  const image = sharp(bytes, { limitInputPixels: maxSide(kind) ** 2, failOn: "warning" });
  const metadata = await image.metadata();
  if (metadata.format !== "webp" || !metadata.width || !metadata.height || metadata.width > maxSide(kind) || metadata.height > maxSide(kind) ||
      (metadata.pages ?? 1) !== 1 || metadata.exif || metadata.iptc || metadata.xmp) throw new Error("Invalid reviewed photo");
  // Fully decode before trusting the compressed file. Preserve the signed-in-catalog bytes.
  await image.raw().toBuffer();
  await mkdir(directory(kind), { recursive: true, mode: 0o700 });
  const temp = path.join(directory(kind), "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
    await rename(temp, path.join(directory(kind), filename));
  } finally { await rm(temp, { force: true }); }
  return true;
}

const inFlight = new Map<string, Promise<boolean>>();
export async function ensureReviewedPhoto(digest: string, load: () => Promise<Response>, kind: MediaKind = "reviewed") {
  const cacheKey = kind + ":" + digest;
  const existing = inFlight.get(cacheKey);
  if (existing) return existing;
  const task = downloadReviewedPhoto(digest, load, kind);
  inFlight.set(cacheKey, task);
  try { return await task; }
  finally { if (inFlight.get(cacheKey) === task) inFlight.delete(cacheKey); }
}

type PhotoLoader = (productId: string, digest: string) => Promise<Response>;
const failures = new Map<string, number>();

/** Downloads outside the catalog transaction; each complete gallery switches in one publication.
 * A failed image never stops prices, stock or text. Subsequent polls retry the missing file.
 */
export async function materializeReviewedGalleries(source: Catalog, previous: Catalog | null, load: PhotoLoader): Promise<Catalog> {
  const requested = new Map<string, string[]>();
  for (const p of source.products) {
    if (!p.visible) continue;
    for (const photo of p.reviewed_gallery ?? []) {
      const digest = referencePattern.exec(photo.file)?.[1];
      if (!digest) continue;
      const owners = requested.get(digest) ?? [];
      if (!owners.includes(p.id)) owners.push(p.id);
      requested.set(digest, owners);
    }
  }
  const ready = new Set<string>(), todo: { digest: string; productId: string }[] = [];
  const now = Date.now();
  for (const [digest, until] of failures) if (until <= now) failures.delete(digest);
  for (const [digest, owners] of requested) {
    if (await readReviewedPhoto(digest + ".webp")) { ready.add(digest); continue; }
    // Bounded work per poll; failed downloads yield to other products.
    if (!failures.has(digest) && todo.length < 6) todo.push({ digest, productId: owners[0] });
  }
  for (let i = 0; i < todo.length; i += 3) {
    await Promise.all(todo.slice(i,i+3).map(async ({ digest, productId }) => {
      try { if (await ensureReviewedPhoto(digest, () => load(productId, digest))) ready.add(digest); }
      catch {
        if (failures.size < 2048) failures.set(digest, Date.now() + 90_000);
      }
    }));
  }
  const old = new Map(previous?.products.map(p => [p.id, p]) ?? []);
  const fallback = new Map<string, Catalog["products"][number]["media"]>();
  for (const p of source.products) {
    if (!p.photo_selection_pending && !p.reviewed_gallery?.length) continue;
    const prior = old.get(p.id)?.media;
    if (!prior) continue;
    const checks = await Promise.all(prior.map(async photo => {
      const digest = referencePattern.exec(photo.file)?.[1];
      return !digest || !!await readReviewedPhoto(digest + ".webp");
    }));
    if (checks.every(Boolean)) fallback.set(p.id, prior);
  }
  return { ...source, products: source.products.map(p => {
    const { reviewed_gallery: desired, ...product } = p;
    if (desired?.length && desired.every(photo => {
      const digest = referencePattern.exec(photo.file)?.[1];
      return !!digest && ready.has(digest);
    })) {
      return { ...product, media: desired, photo_selection_pending: false };
    }
    if (product.photo_selection_pending || desired?.length) {
      return { ...product, media: fallback.get(p.id) ?? p.media, photo_selection_pending: true };
    }
    return product;
  }) };
}


const canonicalFailures = new Map<string, number>();
let lastCanonicalAttempt: string | undefined;
/** Prefetch only; it cannot change the published assortment or make an item purchasable. */
export async function prefetchCanonicalGalleries(source: Catalog, load: PhotoLoader) {
  const now=Date.now();
  for(const [digest,until] of canonicalFailures) if(until<=now) canonicalFailures.delete(digest);
  const owners = new Map<string, string>();
  for (const product of source.products) {
    if (!product.visible) continue;
    for (const photo of product.canonical_gallery ?? []) {
      const digest = /^canonical\/([a-f0-9]{64})\.webp$/.exec(photo.file)?.[1];
      if (digest && !owners.has(digest)) owners.set(digest, product.id);
    }
  }
  const entries = [...owners];
  // Continue after the last attempt so unavailable files cannot monopolize the next poll.
  const start = entries.findIndex(([digest]) => digest === lastCanonicalAttempt) + 1;
  const jobs: [string, string][] = [];
  for (let offset = 0; offset < entries.length && jobs.length < 6; offset++) {
    const entry = entries[(start + offset) % entries.length];
    const [digest] = entry;
    if (canonicalFailures.has(digest) || await readReviewedPhoto(digest + ".webp", "canonical")) continue;
    jobs.push(entry);
    lastCanonicalAttempt = digest;
  }
  let completed=0;
  for(let i=0;i<jobs.length;i+=3) {
    await Promise.all(jobs.slice(i,i+3).map(async ([digest,id])=>{
      try { if(await ensureReviewedPhoto(digest,()=>load(id,digest),"canonical")) completed++; }
      catch { if(canonicalFailures.size<2048) canonicalFailures.set(digest,Date.now()+90_000); }
    }));
  }
  return completed;
}


/** Validate exact immutable files, not just the directory listing. */
export async function canonicalGalleryReady(product:Product) {
  if (!product.canonical_gallery?.length) return false;
  for(const photo of product.canonical_gallery) {
    const file=/^canonical\/([a-f0-9]{64}\.webp)$/.exec(photo.file)?.[1];
    if(!file || !await readReviewedPhoto(file,"canonical")) return false;
  }
  return true;
}

/** Never publish a partially received canonical gallery or use a historical fallback. */
export async function materializeCanonicalGalleries(source:Catalog):Promise<Catalog> {
  const products:Product[]=[];
  const hidden=new Set<string>();
  for(const p of source.products) {
    if(p.catalog_origin!=="canonical") { products.push(p); continue; }
    const {canonical_gallery,...product}=p;
    if (!await canonicalGalleryReady(p)) {
      // The read-only feed authorizes the listing independently of media. Do not
      // delay its stock or publish partial images while the photo queue drains.
      if (source.source.transition === "catalog_readonly") {
        products.push({ ...product, media: [], photo_selection_pending: true });
      } else hidden.add(p.id);
      continue;
    }
    products.push({...product,media:canonical_gallery!,photo_selection_pending:false});
  }
  return {...source,products:products.map(p=>({...p,relations:p.relations.filter(r=>!hidden.has(r.product_id)),
    ...(p.editorial_links ? {editorial_links:p.editorial_links.filter(r=>!hidden.has(r.product_id))}: {})}))};
}
