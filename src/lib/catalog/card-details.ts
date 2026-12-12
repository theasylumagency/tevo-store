import type { Product, Spec } from "./types";
import { formatSpec, productHighlights } from "./product-presentation";

const extra = ["fuel_tank_l", "capacity_l", "working_depth_cm", "displacement_cc", "wheel_size", "weight_kg", "throughput", "max_load_kg"];
const clean = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
const parts = (p: Product) => p.features.map(v => v.trim()).filter(v => v && v.length <= 58);

export type CardDetails = { specs: Spec[]; feature?: string };

/** Compare only like products with identical headline facts. Missing data is never a difference. */
export function cardDetails(products: Product[]) {
  const result = new Map<string, CardDetails>();
  const groups = new Map<string, Product[]>();
  for (const p of products) {
    const specs = productHighlights(p);
    result.set(p.id, { specs });
    if (!p.visible || !specs.length) continue;
    const key = JSON.stringify([p.product_type, ...specs.map(s => [s.key, clean(formatSpec(s))])]);
    const peers = groups.get(key) ?? [];
    peers.push(p);
    groups.set(key, peers);
  }
  for (const peers of groups.values()) {
    if (peers.length < 2) continue;
    const columns = extra.map(key => peers.map(p => p.specs.find(s => s.key === key && s.value.trim())))
      .filter((column): column is Spec[] => column.every((s): s is Spec => !!s) &&
        new Set(column.map(s => clean(formatSpec(s)))).size > 1);
    // Keep one familiar reference value alongside a practical difference.
    peers.forEach((p, i) => {
      const base = result.get(p.id)!.specs;
      const specs = columns.length ? [base[0], columns[0][i]] : base;
      const feature = parts(p).find(v => !clean(p.name).includes(clean(v)) &&
        peers.some(q => q !== p && parts(q).length && !parts(q).includes(v)));
      result.set(p.id, { specs, feature });
    });
  }
  return result;
}

/** Do not drop a model suffix just because a shorter code is present in the name. */
export function cardIdentity(p: Product, brand: string | null) {
  const words = (s: string) => " " + clean(s).replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim() + " ";
  const title = words(p.name);
  return {
    brand: brand && !title.includes(words(brand)) ? brand : null,
    model: p.model && !title.includes(words(p.model)) ? p.model : null,
  };
}
