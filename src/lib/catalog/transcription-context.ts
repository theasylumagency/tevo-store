import type { Catalog, Product } from "./types";

export const TRANSCRIPTION_PROMPT = "მყიდველი სასოფლო-სამეურნეო და საბაღე ტექნიკის მაღაზიაში ხმით ეძებს პროდუქტს. " +
  "ბრენდები და მოდელის კოდები ლათინური ასოებით იწერება.";
const MAX_KEYWORDS = 80;

// The transcription API rejects a whole request that contains these characters in a keyword.
const clean = (value: string) => value.replace(/[<>\r\n]/g, " ").replace(/\s+/g, " ").trim();

/** Literal catalog words a shopper is likely to say: brands in both scripts, product types and short model codes.
 * Only published products count, so the hint never introduces a name the store cannot show. */
export function transcriptionKeywords(catalog: Pick<Catalog, "brands" | "product_types">, visible: Product[]): string[] {
  const brandIds = new Set(visible.map(p => p.brand).filter(Boolean));
  const typeIds = new Set(visible.map(p => p.product_type));
  const brands = catalog.brands.filter(b => brandIds.has(b.id)).flatMap(b => [b.name, b.name_ka ?? ""]);
  const types = catalog.product_types.filter(t => typeIds.has(t.id)).map(t => t.name);
  // Short codes such as 170F are said aloud; long supplier codes are not.
  const counts = new Map<string, number>();
  for (const p of visible) if (p.model && /\d/.test(p.model) && p.model.length <= 8) counts.set(p.model, (counts.get(p.model) ?? 0) + 1);
  const models = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([model]) => model);
  return [...new Set([...brands, ...types, ...models].map(clean).filter(Boolean))].slice(0, MAX_KEYWORDS);
}
