import type { Destination } from "@/lib/delivery/tariff";
import { translit } from "@/lib/translit";

// Index the public directory once per revision. No keystrokes or street details leave the browser.
const fold = (text:string) => text.normalize("NFC").toLowerCase().replace(/[.,·()\s-]+/gu," ").trim();

export function indexDestinations(rows:readonly Destination[]) {
  return rows.map(row => {
    const name = fold(row.name);
    const text = fold([name,row.area,row.kind,row.unit,row.region].filter(Boolean).join(" "));
    return {row, name, latin:translit(name), text:text + " " + translit(text)};
  });
}

/** Every term must match the same record. Postal codes only narrow the choices. */
export function searchDestinations(index:ReturnType<typeof indexDestinations>, query:string) {
  const normalized = fold(query);
  if (!normalized) return [];
  const terms = normalized.split(" ");
  const exact:Destination[] = [], prefix:Destination[] = [], rest:Destination[] = [];
  for (const {row,name,latin,text} of index) {
    if (!terms.every(term => /^\d+$/.test(term)
      ? row.codes?.some(code => code.startsWith(term))
      : text.includes(term))) continue;
    if (normalized === name || normalized === latin) exact.push(row);
    else if (name.startsWith(terms[0]) || latin.startsWith(terms[0])) prefix.push(row);
    else rest.push(row);
  }
  return [...exact,...prefix,...rest];
}

/** A search result may cover many streets. Carry a code only if the user provided it. */
export function selectedCode(row:Destination, query:string) {
  const codes = fold(query).split(" ").filter(value => /^\d{4}$/.test(value));
  return codes.length === 1 && row.codes?.includes(codes[0]) ? codes[0] : "";
}
