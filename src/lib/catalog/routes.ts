/**
 * Known public URLs, for the proxy (no "server-only"/next-cache imports: proxy runs outside React rendering).
 * With streaming, a page can no longer change its HTTP status once the shell is sent, so unknown
 * product/category/legal slugs are answered with a real 404 here, before rendering starts.
 */
import { LEGAL_SLUGS } from "@/content/legal";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storeCatalogs, categoryPreferences } from "@/db/schema";
import { forStore } from "./lock";
import { readPublication } from "./published";
import { categoryNavigation } from "./category-navigation";
import type { Catalog } from "./types";

const slug = (id: string) => id.toLowerCase().replace(/_/g, "-");

export interface KnownRoutes { products: Set<string>; categories: Set<string>; types: Set<string>; info: Set<string> }

export function buildRoutes(c: Catalog): KnownRoutes {
  const visible = c.products.filter(p => p.visible);
  const visibleTypes = new Set(visible.map(p => p.product_type));
  const categories = new Set<string>();
  const types = new Set<string>();
  for (const cat of categoryNavigation(c, true)) {
    categories.add(cat.slug);
    for (const ty of cat.types) types.add(cat.slug + "/" + ty.slug);
  }
  // Keep original type URLs working after all of their products are moved.
  for (const type of c.product_types) {
    if (!visibleTypes.has(type.id)) continue;
    categories.add(slug(type.category));
    types.add(slug(type.category) + "/" + slug(type.id));
  }
  return { products: new Set(visible.map(p => p.slug)), categories, types, info: new Set(LEGAL_SLUGS) };
}

const TTL_MS = 5 * 60_000;
let cached: { at: number; revision: string; routes: KnownRoutes } | null = null;
const inflight = new Map<string, Promise<KnownRoutes>>();

export async function knownRoutes(checkRevision = true): Promise<KnownRoutes> {
  // Local reparenting and Hub imports both change routable pairs. Proxy processes
  // do not share the app's Next cache, so use the two small database revisions.
  const fresh = cached && Date.now() - cached.at < TTL_MS;
  if (!checkRevision && fresh && cached) return cached.routes;
  try {
    const [row] = await (await getDb()).select({
      policy: storeCatalogs.policyVersion, preferences: categoryPreferences.revision,
    }).from(storeCatalogs).leftJoin(categoryPreferences, eq(categoryPreferences.storeId, storeCatalogs.storeId))
      .where(forStore()).orderBy(desc(categoryPreferences.revision)).limit(1);
    const revision = String(row?.policy) + "/" + (row?.preferences ?? 0);
    if (fresh && cached?.revision === revision) return cached.routes;
    const existing = inflight.get(revision);
    if (existing) return await existing;
    const pending = readPublication().then(c => {
      const routes = buildRoutes(c);
      cached = { at: Date.now(), revision, routes };
      return routes;
    }).finally(() => inflight.delete(revision));
    inflight.set(revision, pending);
    return await pending;
  } catch (e) {
    if (cached) return cached.routes;
    throw e;
  }
}

/** true = render normally, false = unknown slug (404). Non-catalog paths are always true. */
export function isKnownPath(pathname: string, r: KnownRoutes): boolean {
  const parts = pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (parts[0] === "p") return parts.length === 2 && r.products.has(parts[1]);
  if (parts[0] === "info") return parts.length === 2 && r.info.has(parts[1]);
  if (parts[0] === "catalog") {
    if (parts.length === 1) return true;
    if (parts.length === 2) return r.categories.has(parts[1]);
    if (parts.length === 3) return r.types.has(`${parts[1]}/${parts[2]}`);
    return false;
  }
  return true;
}
