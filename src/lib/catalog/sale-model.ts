import { toTetri } from "../money";
import type { Catalog, Product } from "./types";

export type SaleWindow = { id: number; amount: number; start: number; end: number; regular: number; lowest: number };
export type SaleWindows = Record<string, SaleWindow>;
export function currentTetri(price: Product["price"] | null | undefined) {
  const value = price?.promo ?? price?.base;
  return value == null ? null : toTetri(value);
}
export function saleAllowed(amount: number, source?: Product, normal?: Product) {
  const floor = currentTetri(source?.price), usual = currentTetri(normal?.price);
  return !!normal?.visible && floor !== null && usual !== null && amount >= floor && amount < usual;
}
export function salePrice(normal: Product["price"], sale: SaleWindow | undefined, now: number): Product["price"] {
  if (!sale || now < sale.start || now >= sale.end) return normal;
  return { currency: "GEL", base: sale.regular / 100, promo: sale.amount / 100, lowest30: sale.lowest / 100 };
}
export type SaleSnapshot = { catalog: Catalog; windows: SaleWindows };
export function resolveSales({ catalog, windows }: SaleSnapshot, now: number) {
  const entries = Object.entries(windows);
  if (!entries.length) return catalog;
  // A boundary is itself a publication change, including automatic expiry.
  const version = Math.max(Date.parse(catalog.generated_at), ...entries.flatMap(([,w]) =>
    [w.start, w.end].filter(time => time <= now)));
  return { ...catalog, generated_at: new Date(version).toISOString(), products: catalog.products.map(p => {
    const price = salePrice(p.price, windows[p.id], now);
    return price === p.price ? p : { ...p, price };
  }) };
}
type Transition = { at: number; before: number | null };
type Interval = { start: number; end: number; amount: number };
/** Combine normal-price transitions with earlier local offers over half-open sale intervals. */
export function priorLowest(start: number, normal: number, history: Transition[], earlier: Interval[]) {
  const from = start - 30 * 86400_000;
  const points = new Set([from]);
  for (const h of history) if (h.at >= from && h.at < start) points.add(h.at);
  for (const w of earlier) for (const t of [w.start, w.end]) if (t >= from && t < start) points.add(t);
  let lowest: number | null = null;
  for (const t of points) {
    const prior = earlier.find(w => w.start <= t && t < w.end);
    const next = history.find(h => h.at > t);
    const price = prior ? prior.amount : next ? next.before : normal;
    if (price !== null) lowest = Math.min(lowest ?? price, price);
  }
  return lowest ?? normal;
}
