import { formatSpec } from "../catalog/product-presentation";
import { formatPrice } from "../format";
import { t } from "../../i18n";
import { cleanChoiceIds, MAX_COMPARE, type ChoiceProduct } from "./types";

export interface ComparisonRow {
  key: string;
  label: string;
  values: (string | null)[];
  different: boolean;
  kind: "identity" | "price" | "availability" | "attribute" | "spec";
}

/** Formatting differences do not imply a different specification; units and case retain their meaning. */
export function comparisonValue(value: string | null | undefined) {
  return value?.normalize("NFC").trim().replace(/\s+/gu, " ") || null;
}

export function sameComparisonType(products: readonly ChoiceProduct[]) {
  return products.length > 0 && products.every((product) => product.productType === products[0].productType);
}

/** Missing facts stay null, and source keys/units are never merged or converted. */
export function buildComparisonRows(products: readonly ChoiceProduct[]): ComparisonRow[] {
  if (!sameComparisonType(products)) return [];
  const rows: ComparisonRow[] = [];
  const add = (key: string, label: string, values: (string | null | undefined)[], kind: ComparisonRow["kind"]) => {
    const normalized = values.map(comparisonValue);
    rows.push({ key, label, values: normalized, different: new Set(normalized).size > 1, kind });
  };
  add("brand", "ბრენდი", products.map((p) => p.brand), "identity");
  add("model", "მოდელი", products.map((p) => p.model), "identity");
  add("price", "ფასი", products.map((p) => p.price.base === null ? null : formatPrice(p.price.promo ?? p.price.base)), "price");
  if (products.every(p => !p.hideAvailability)) add("availability", "ხელმისაწვდომობა", products.map((p) => t(`product.availability.${p.availability}`)), "availability");

  const attributes = new Map(products.flatMap((p) => p.attributes.map((a) => [a.key, a.label] as const)));
  for (const [key, label] of attributes) {
    add(`attribute:${key}`, label || key, products.map((p) => {
      const value = p.attributes.find((a) => a.key === key)?.value;
      return typeof value === "boolean" ? value ? "კი" : "არა" : value;
    }), "attribute");
  }

  const specs = new Map<string, { label: string; units: Set<string> }>();
  for (const product of products) {
    for (const spec of product.specs) {
      if (spec.key === "model" || !spec.value.trim()) continue;
      const entry = specs.get(spec.key) ?? { label: "", units: new Set<string>() };
      entry.label = comparisonValue(spec.label) ?? spec.key;
      const unit = comparisonValue(spec.unit);
      if (unit) entry.units.add(unit);
      specs.set(spec.key, entry);
    }
  }
  const labelCounts = new Map<string, number>();
  for (const { label } of specs.values()) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  for (const [key, { label, units }] of specs) {
    // Distinct measurements may share a human label (e.g. power in kW and hp).
    // Clarify only with units actually present in the source; never infer or convert them.
    const rowLabel = (labelCounts.get(label) ?? 0) > 1 && units.size > 0
      ? `${label} (${[...units].join(" / ")})` : label;
    add(`spec:${key}`, rowLabel, products.map((p) => {
      const spec = p.specs.find((s) => s.key === key && s.value.trim());
      return spec ? formatSpec(spec) : null;
    }), "spec");
  }
  return rows;
}

/** Query links are bounded independently of local storage; invalid input is disclosed by the view. */
export function parseComparisonQuery(input: string | string[] | undefined) {
  const shared = input !== undefined;
  const raw = (Array.isArray(input) ? input : [input ?? ""]).flatMap((value) => value.split(",")).filter(Boolean);
  const valid = cleanChoiceIds(raw, MAX_COMPARE + 1);
  const ids = valid.slice(0, MAX_COMPARE);
  return { shared, ids, trimmed: valid.length > MAX_COMPARE || raw.some((id) => !cleanChoiceIds([id]).length) };
}

/** Only unambiguous scalar measurements with a declared, matching unit qualify.
 * No conversion, ranges, guessed units, missing values or zero denominators. */
function comparableScalar(value: string, unit: string): number | null {
  const normalized = comparisonValue(value);
  if (!normalized) return null;
  const raw = normalized.endsWith(unit) ? normalized.slice(0, -unit.length).trim() : normalized;
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const result = Number(raw);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

export function comparisonDeltas(row: ComparisonRow, products: readonly ChoiceProduct[]): (number | null)[] {
  const none = products.map(() => null);
  if (!sameComparisonType(products) || products.length < 2) return none;
  let values: (number | null)[];
  if (row.kind === "price") {
    const currency = products[0].price.currency;
    values = products.map(({ price }) => {
      const current = price.base === null ? null : price.promo ?? price.base;
      return price.currency === currency && current !== null && Number.isFinite(current) && current >= 0 ? current : null;
    });
  } else if (row.kind === "spec") {
    const key = row.key.slice("spec:".length);
    const specs = products.map(p => {
      const matching = p.specs.filter(s => s.key === key);
      return matching.length === 1 ? matching[0] : undefined;
    });
    const unit = comparisonValue(specs[0]?.unit);
    if (!unit) return none;
    values = specs.map(spec => spec && comparisonValue(spec.unit) === unit ? comparableScalar(spec.value, unit) : null);
  } else return none;
  const baseline = values[0];
  if (baseline === null || baseline <= 0) return none;
  return values.map((value, index) => {
    if (index === 0 || value === null || value === baseline) return null;
    const percent = ((value - baseline) / baseline) * 100;
    return Number.isFinite(percent) ? percent : null;
  });
}

export function formatComparisonDelta(percent: number): string {
  const magnitude = Math.abs(percent);
  const sign = percent < 0 ? "−" : "+";
  const rounded = Math.round(magnitude);
  return sign + (rounded === 0 ? "<1" : String(rounded)) + "%";
}
