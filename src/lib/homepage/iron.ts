import type { StorefrontPresentation } from "../../config/presentation";
import type { Catalog, Product, Spec } from "../catalog/types";
import { homeEligible } from "./selection";

/** Only the four equipment families in the submitted design have a diagram yet. */
export const ironTypes = ["MOTOBLOCK", "FEED_MILL", "SPRAYER", "ATV"] as const;
export type IronType = typeof ironTypes[number];
export interface IronSelection {
  mode: "auto" | "manual" | "hidden";
  ids: string[];
}

const preferred: Record<IronType, string> = {
  MOTOBLOCK: "motobloki-hiromiki-mq170gs",
  FEED_MILL: "martsvleulis-sapkvavi-elektro-mankana-4hp-220v-barbaros",
  SPRAYER: "maghali-tsnevis-shemaskhurebeli-aparati-misabmelit",
  ATV: "kvadrotsikli-fixtop-125cc-shavi",
};
const power = ["power_hp", "power_kw", "power_w"];
const priority: Record<IronType, string[][]> = {
  MOTOBLOCK: [power, ["working_width_cm"], ["working_depth_cm"], ["weight_kg"], ["displacement_cc"], ["rpm"]],
  FEED_MILL: [power, ["voltage_v"], ["rpm"], ["weight_kg"], ["throughput"], ["dimensions"]],
  SPRAYER: [["capacity_l"], ["x_sheskhurebis-maksimaluri-motsuloba"], power, ["weight_kg"], ["dimensions"], ["displacement_cc"], ["rpm"], ["fuel_tank_l"]],
  ATV: [["displacement_cc"], ["max_speed_kmh"], ["max_load_kg"], ["weight_kg"], power, ["fuel_tank_l"]],
};
// The exhibition is a visual invitation, not a second product dossier.
const calloutPriority: Record<IronType, string[][]> = {
  MOTOBLOCK: [["working_width_cm"], ["working_depth_cm"], power, ["weight_kg"]],
  FEED_MILL: [power, ["rpm"], ["voltage_v"], ["throughput"]],
  SPRAYER: [["capacity_l", "x_sheskhurebis-maksimaluri-motsuloba"], power, ["weight_kg"], ["dimensions"]],
  ATV: [["max_load_kg"], ["max_speed_kmh"], ["displacement_cc"], ["weight_kg"]],
};

function isIronType(type: string): type is IronType {
  return (ironTypes as readonly string[]).includes(type);
}
function publishedFact(spec?: Spec): spec is Spec {
  return !!spec && !!spec.label.trim() && /\d/.test(spec.value.trim());
}

/** Retain the published display value, including ranges. Never derive or guess a dimension. */
export function ironValue(spec: Spec) {
  const value = spec.value.trim(), unit = spec.unit?.trim();
  return unit && !value.includes(unit) ? value + " " + unit : value;
}
export function ironFacts(p: Product): Spec[] {
  if (!isIronType(p.product_type)) return [];
  return priority[p.product_type].flatMap(keys => {
    const spec = keys.map(key => p.specs.find(s => s.key === key && publishedFact(s))).find(publishedFact);
    return spec ? [spec] : [];
  }).slice(0, 4);
}
export function ironEligible(p: Product) {
  return homeEligible(p) && ironFacts(p).length >= 2;
}

export function selectIronProducts(selection: IronSelection, products: Product[], presentation: StorefrontPresentation = "asylum-lab"): Product[] {
  if (selection.mode === "hidden") return [];
  const eligible = products.filter(ironEligible);
  if (selection.mode === "manual") {
    const byId = new Map(eligible.map(p => [p.id, p]));
    return [...new Set(selection.ids)].flatMap(id => byId.get(id) ?? []).slice(0, 4);
  }
  // Stable per-family fallback if the illustrative model is no longer public.
  // Manual selection is never silently replaced.
  return ironTypes.flatMap(type => {
    const group = eligible.filter(p => p.product_type === type);
    const firstChoice = presentation === "rodo" && type === "MOTOBLOCK" ? "motobloki-amur-170gs" : preferred[type];
    return group.find(p => p.slug === firstChoice) ?? group[0] ?? [];
  });
}

export interface IronCardModel {
  product: Product;
  type: IronType;
  typeLabel: string;
  facts: Spec[];
  callouts: Spec[];
  notes: Spec[];
}
export function buildIronCards(selection: IronSelection, catalog: Catalog, presentation: StorefrontPresentation = "asylum-lab"): IronCardModel[] {
  const labels = new Map(catalog.product_types.map(t => [t.id, t.name]));
  return selectIronProducts(selection, catalog.products, presentation).flatMap(product => {
    const type = product.product_type;
    if (!isIronType(type)) return [];
    const facts = ironFacts(product);
    const preferredFacts = calloutPriority[type].flatMap(keys => {
      const spec = keys.map(key => product.specs.find(s => s.key === key && publishedFact(s))).find(publishedFact);
      return spec ? [spec] : [];
    });
    // Fill a missing preferred value with another real fact. Do not repeat a
    // field or show the same power in two different units.
    const annotated: Spec[] = [];
    for (const spec of [...preferredFacts, ...facts]) {
      if (annotated.some(s => s.key === spec.key || (power.includes(s.key) && power.includes(spec.key)))) continue;
      annotated.push(spec);
      if (annotated.length === 2) break;
    }
    const notes = ["warranty_months", "country"].flatMap(key => {
      const spec = product.specs.find(s => s.key === key && s.label.trim() && s.value.trim());
      return spec ? [spec] : [];
    });
    return [{ product, type, typeLabel: labels.get(type) ?? type, facts, callouts: annotated, notes }];
  });
}
