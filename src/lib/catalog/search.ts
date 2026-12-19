import { farmWork, farmBudget, partsQuery } from "./agrotrade-search";
import { variantLabels } from "./variant-labels";
import type { Catalog, Product } from "./types";
import { intentProducts, knownIntent, isIntent, MAX_QUERY } from "./search-intent";
import { translit } from "../translit";

/** Public, JSON-serializable search data. Never send the full catalog to the header. */
export interface SearchDocument {
  id: string;
  slug: string;
  name: string;
  model: string | null;
  variantLabel?: string;
  brandId: string | null;
  brandName: string | null;
  typeId: string;
  categoryId: string;
  price: number | null;
  image: string | null;
  hideAvailability?: boolean;
  availability: Product["availability"]["status"];
  shaft: string | null;
  powerHp: number | null;
  codes: string[];
  /** Short existing public names only: no descriptions, review notes, or provenance. */
  aliases: string[];
}

export interface SearchTaxon {
  id: string;
  label: string;
  href: string;
  count: number;
  aliases?: string[];
  ancestors?: string[];
}

export interface CatalogSearchIndex {
  products: SearchDocument[];
  types: SearchTaxon[];
  categories: SearchTaxon[];
  brands: { id: string; name: string; nameKa?: string }[];
}

export interface SearchMatch {
  item: SearchDocument;
  score: number;
  match: "exact" | "prefix" | "transliteration" | "fuzzy" | "intent";
}

export interface CatalogSearchResult {
  query: string;
  intent?: string;
  namedType?: { type: SearchTaxon; brand?: { label: string; href: string } };
  recognized?: RecognizedSearch;
  products: SearchMatch[];
  total: number;
  /** A real word correction, never a silently changed model or number. */
  correction: string | null;
  types: SearchTaxon[];
  categories: SearchTaxon[];
}

const slug = (id: string) => id.toLowerCase().replace(/_/g, "-");
const TYPE_ALIASES: Record<string, string[]> = { MOTOBLOCK: ["კულტივატორი", "კულტივატორები"] };

export function createSearchIndex(catalog: Catalog, products: Product[] = catalog.products): CatalogSearchIndex {
  const visible = products.filter((product) => product.visible);
  const labels = variantLabels(visible);
  const brands = new Map(catalog.brands.map((brand) => [brand.id, brand]));
  const parents = new Map(catalog.categories.map(c => [c.id, c.parent_id]));
  const ancestors = new Map(catalog.categories.map(c => {
    const path = new Set<string>();
    let id = c.parent_id;
    while (id && id !== c.id && !path.has(id)) {
      path.add(id);
      id = parents.get(id);
    }
    return [c.id, [...path]];
  }));
  const counts = new Map<string, number>();
  for (const p of visible) {
    for (const id of [p.category, ...(ancestors.get(p.category) ?? [])]) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return {
    products: visible.map((p) => {
      const image = p.media.find((m) => m.role === "main") ?? p.media[0];
      return {
        id: p.id, slug: p.slug, name: p.name, model: p.model,
        ...(labels.has(p.id) ? { variantLabel: labels.get(p.id) } : {}),
        brandId: p.brand, brandName: p.brand ? brands.get(p.brand)?.name ?? p.brand : null,
        typeId: p.product_type, categoryId: p.category,
        price: p.price.promo ?? p.price.base, image: image ? `/media/${image.file}` : null,
        shaft: typeof p.attributes.shaft === "string" ? p.attributes.shaft : null,
        powerHp: p.specs.find(s => s.key === "power_hp")?.num ?? null,
        availability: p.availability.status,
        ...(p.availability.source === "preview" ? { hideAvailability: true } : {}),
        codes: Object.values(p.codes).filter(Boolean),
        aliases: [...new Set([p.name_legacy, p.subtitle].filter((value): value is string => Boolean(value)))],
      };
    }),
    types: catalog.product_types.map((type) => ({
      id: type.id, label: type.name_plural, aliases: [type.name, type.id.toLowerCase().replace(/_/g, " "), ...(TYPE_ALIASES[type.id] ?? [])],
      href: `/catalog/${slug(type.category)}/${slug(type.id)}`, count: visible.filter(p => p.product_type === type.id).length,
    })).filter((type) => type.count > 0),
    categories: catalog.categories.map((category) => ({
      id: category.id, label: category.name, href: `/catalog/${slug(category.id)}`, count: counts.get(category.id) ?? 0,
      ...(ancestors.get(category.id)?.length ? { ancestors: ancestors.get(category.id) } : {}),
    })).filter((category) => category.count > 0),
    brands: catalog.brands.map((brand) => ({ id: brand.id, name: brand.name, ...(brand.name_ka ? { nameKa: brand.name_ka } : {}) })),
  };
}

const KEYBOARD: Record<string, string> = {
  q: "ქ", w: "წ", e: "ე", r: "რ", t: "ტ", y: "ყ", u: "უ", i: "ი", o: "ო", p: "პ",
  a: "ა", s: "ს", d: "დ", f: "ფ", g: "გ", h: "ჰ", j: "ჯ", k: "კ", l: "ლ",
  z: "ზ", x: "ხ", c: "ც", v: "ვ", b: "ბ", n: "ნ", m: "მ",
  T: "თ", R: "ღ", S: "შ", J: "ჟ", C: "ჩ", W: "ჭ", Z: "ძ",
};
const LATIN_KEYS = Object.fromEntries(Object.entries(KEYBOARD).map(([key, letter]) => [letter, key]));
const georgianKeys = (value: string) => [...value].map((char) => KEYBOARD[char] ?? KEYBOARD[char.toLowerCase()] ?? char).join("");
const latinKeys = (value: string) => [...value].map((char) => LATIN_KEYS[char] ?? char).join("");
const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");
const identifier = (value: string) => {
  const normalized = fold(value).replace(/\s/g, "").replace(/[‐‑–—]/g, "-");
  // A separator between numbers can be a dimension: 4.00-8 must not become 4.0-08.
  return normalized.replace(/[-_]/g, (separator, offset: number) =>
    /\d/.test(normalized[offset - 1] ?? "") && /\d/.test(normalized[offset + 1] ?? "") ? separator : "");
};
const words = (value: string) => value.match(/[\p{L}\p{N}]+(?:[.\/-][\p{L}\p{N}]+)*/gu) ?? [];
const hasNumber = (value: string) => /\d/.test(value);

interface Term {
  raw: string;
  primary: string;
  forms: string[];
  numeric: boolean;
}

function term(raw: string): Term {
  const numeric = hasNumber(raw);
  // A Latin model letter is an identifier, not a word to transliterate (170F must not become 170P).
  const variants = numeric
    ? [raw, /[ა-ჰᲐ-Ჿ]/u.test(raw) ? latinKeys(raw.toLowerCase()) : raw]
    : [raw, translit(raw.toLowerCase()), latinKeys(raw.toLowerCase()), translit(georgianKeys(raw))];
  return { raw, primary: identifier(raw), forms: [...new Set(variants.map(identifier))], numeric };
}

interface WeightedTerm extends Term { weight: number; correctable: boolean; identifier?: boolean }
interface PreparedDocument { item: SearchDocument; terms: WeightedTerm[]; identifiers: string[] }
interface PreparedIndex { products: PreparedDocument[]; vocabulary: WeightedTerm[] }
const preparedIndexes = new WeakMap<CatalogSearchIndex, PreparedIndex>();

function prepare(index: CatalogSearchIndex): PreparedIndex {
  const cached = preparedIndexes.get(index);
  if (cached) return cached;
  const types = new Map(index.types.map((type) => [type.id, type]));
  const categories = new Map(index.categories.map((category) => [category.id, category]));
  const brands = new Map(index.brands.map((brand) => [brand.id, brand]));
  const protectedIdentifiers = new Set(index.products.flatMap((item) => [item.model, ...item.codes])
    .filter((value): value is string => Boolean(value) && !hasNumber(value!)).map(identifier));
  const vocabulary = new Map<string, WeightedTerm>();
  const products = index.products.map((item) => {
    const terms = new Map<string, WeightedTerm>();
    function add(value: string | undefined | null, weight: number, correctable = true, modelOrCode = false) {
      for (const raw of words(value ?? "")) {
        const next = { ...term(raw), weight, correctable: correctable && !hasNumber(raw) && !protectedIdentifiers.has(identifier(raw)), identifier: modelOrCode };
        const previous = terms.get(next.primary);
        if (!previous || previous.weight < weight) terms.set(next.primary, next);
        if (next.correctable && next.primary.length >= 4) {
          const previousWord = vocabulary.get(next.primary);
          if (!previousWord || previousWord.weight < weight) vocabulary.set(next.primary, next);
        }
        if (hasNumber(raw)) {
          // Exact numeric/letter segments allow "AG 170" and "170 F", without fuzzy identifier matching.
          for (const part of raw.match(/[\p{L}]+|\d+(?:\.\d+)?/gu) ?? []) {
            const segment = { ...term(part), weight: weight - 10, correctable: false };
            if (!terms.has(segment.primary)) terms.set(segment.primary, segment);
          }
          for (const part of raw.split(/[-/]/)) {
            const segment = { ...term(part), weight: weight - 5, correctable: false };
            if (!terms.has(segment.primary)) terms.set(segment.primary, segment);
          }
        }
      }
    }
    const type = types.get(item.typeId);
    const category = categories.get(item.categoryId);
    const brand = item.brandId ? brands.get(item.brandId) : undefined;
    add(item.model, 130, false, true);
    item.codes.forEach((code) => add(code, 140, false, true));
    add(item.name, 80);
    add(brand?.name, 100); add(brand?.nameKa, 100);
    add(type?.label, 110); type?.aliases?.forEach((alias) => add(alias, 110));
    add(category?.label, 40);
    category?.ancestors?.forEach(id => add(categories.get(id)?.label, 35));
    item.aliases.forEach((alias) => add(alias, 25));
    return { item, terms: [...terms.values()], identifiers: [item.model, ...item.codes].filter((value): value is string => Boolean(value)).map(identifier) };
  });
  const prepared = { products, vocabulary: [...vocabulary.values()] };
  preparedIndexes.set(index, prepared);
  return prepared;
}

function matchTerm(query: Term, candidate: WeightedTerm): { score: number; match: SearchMatch["match"] } | null {
  if (query.primary === candidate.primary) return { score: candidate.weight + 30, match: "exact" };
  if (query.forms.some((form) => candidate.forms.includes(form))) return { score: candidate.weight + 20, match: "transliteration" };
  if (query.numeric && candidate.numeric && candidate.identifier && query.primary.length >= 4) {
    const completesModel = query.forms.some((prefix) => /[a-z]/.test(prefix) && candidate.forms.some((full) => {
      if (!full.startsWith(prefix)) return false;
      const next = full[prefix.length] ?? "";
      // Complete literal model suffixes, but never extend an entered numeric group: MQ170 ≠ MQ1700.
      return !/\d$/.test(prefix) || !/[\d.]/.test(next);
    }));
    if (completesModel) return { score: candidate.weight - 10, match: "prefix" };
  }
  // Numeric tokens are never fuzzy or arbitrary substring matches.
  if (query.numeric || candidate.numeric || query.primary.length < 2) return null;
  if (candidate.forms.some((form) => query.forms.some((q) => form.startsWith(q)))) {
    return { score: candidate.weight, match: "prefix" };
  }
  return null;
}

function rank(products: PreparedDocument[], query: Term[]): SearchMatch[] {
  const matches: SearchMatch[] = [];
  for (const product of products) {
    let score = 0;
    let match: SearchMatch["match"] = "exact";
    let included = true;
    for (const token of query) {
      let best: ReturnType<typeof matchTerm> = null;
      for (const candidate of product.terms) {
        const found = matchTerm(token, candidate);
        if (found && (!best || found.score > best.score)) best = found;
      }
      if (!best) { included = false; break; }
      score += best.score;
      if (best.match === "prefix" || (best.match === "transliteration" && match === "exact")) match = best.match;
    }
    if (!included) continue;
    const phrase = identifier(query.map((token) => token.raw).join(" "));
    if (product.identifiers.includes(phrase)) score += 500;
    else if (identifier(product.item.name) === phrase) score += 300;
    matches.push({ item: product.item, score, match });
  }
  return matches.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, "ka") || a.item.id.localeCompare(b.item.id));
}

/** Small bounded Damerau-Levenshtein distance, including one adjacent key transposition. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let beforePrevious = previous;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let minimum = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
      minimum = Math.min(minimum, row[j]);
    }
    if (minimum > max) return max + 1;
    beforePrevious = previous; previous = row;
  }
  return previous[b.length];
}

function corrections(token: Term, prepared: PreparedIndex): { term: Term; distance: number }[] {
  if (token.numeric || token.primary.length < 4) return [];
  // Do not change a valid word merely because the user's combination has no results.
  if (prepared.products.some((product) => product.terms.some((candidate) => matchTerm(token, candidate)))) return [];
  const max = token.primary.length >= 8 ? 2 : 1;
  const candidates = prepared.vocabulary.flatMap((candidate) => {
    let best = max + 1;
    for (const a of token.forms) for (const b of candidate.forms) {
      // Compare like scripts. A transliteration is already represented as a Latin form.
      if (/[ა-ჰ]/u.test(a) !== /[ა-ჰ]/u.test(b)) continue;
      best = Math.min(best, distance(a, b, max));
    }
    return best > 0 && best <= max ? [{ term: candidate, distance: best }] : [];
  });
  const sameScript = (candidate: Term) => Number(/[ა-ჰ]/u.test(fold(candidate.raw)) === /[ა-ჰ]/u.test(fold(token.raw)));
  candidates.sort((a, b) => a.distance - b.distance || sameScript(b.term) - sameScript(a.term)
    || b.term.weight - a.term.weight || a.term.raw.localeCompare(b.term.raw, "ka"));
  return candidates.slice(0, 3);
}

function taxonResults(taxa: SearchTaxon[], matches: SearchMatch[], key: "typeId" | "categoryId", query: Term[]) {
  const counts = new Map<string, number>();
  const parents = new Map(taxa.map(t => [t.id, t.ancestors]));
  for (const { item } of matches) {
    const id = item[key];
    counts.set(id, (counts.get(id) ?? 0) + 1);
    parents.get(id)?.forEach(parent => counts.set(parent, (counts.get(parent) ?? 0) + 1));
  }
  return taxa.filter((taxon) => counts.has(taxon.id)).map((taxon) => {
    const tokens = words([taxon.label, ...(taxon.aliases ?? [])].join(" ")).map((raw) => ({ ...term(raw), weight: 1, correctable: false }));
    const direct = query.every((token) => tokens.some((candidate) => matchTerm(token, candidate)));
    return { taxon, score: (direct ? 1000 : 0) + (counts.get(taxon.id) ?? 0) };
  }).sort((a, b) => b.score - a.score).slice(0, 4).map(({ taxon }) => taxon);
}

// Georgian declension, compared in Latin form. Each ending is marked when it names the item itself
// (nominative, dative, plural, „-ია“ copula) rather than describing it („-ის“, „-ით“, „-ად“ …).
const declension = (endings: string, primary: string) => [
  ...endings.split(" ").map(e => ({ ending: translit(e === "-" ? "" : e), primary: false })),
  ...primary.split(" ").map(e => ({ ending: translit(e === "-" ? "" : e), primary: true })),
];
// Consonant stems: მოტობლოკ(ი), Winstar, Hiromik(i).
const CONSONANT = declension("ის მა ით ად ში ზე ისთვის ების ებმა ებით ებში ებზე ებისთვის ებად ო", "- ი ს ია ები ებს");
// „ურიკა“ keeps -ა in some cases and drops it in others.
const A_FULL = declension("მ დ ში ზე ო", "- ს ა");
const A_STEM = declension("ის ით ისთვის ების ებით ებში", "ები ებს");
// „ტუმბო“, „ბუფალო“ keep the vowel.
const VOWEL = declension("მ თი დ ში ზე სთვის ების ებით ო", "- ს ა ები ებს");
const PARTICLES = ["ც", "ცა"].map(translit);
const latin = (value: string) => translit(fold(value));

function inflections(word: string) {
  const w = latin(word);
  if (w.length <= 3) return [{ stem: w, endings: declension("", "-") }];
  if (w.endsWith("i")) return [{ stem: w.slice(0, -1), endings: CONSONANT }];
  if (w.endsWith("a")) return [{ stem: w, endings: A_FULL }, { stem: w.slice(0, -1), endings: A_STEM }];
  if (/[eou]$/.test(w)) return [{ stem: w, endings: VOWEL }];
  return [{ stem: w, endings: CONSONANT }];
}
/** How a token relates to a catalog word: an exact inflected form (0) or one typo in a long stem (1); null if neither. */
function inflected(token: string, word: string, fuzzy: boolean): { edits: number; primary: boolean } | null {
  const bases = [token, ...PARTICLES.filter(p => token.endsWith(p) && token.length - p.length >= 3).map(p => token.slice(0, -p.length))];
  // Prefer an exact form over a typo, and a form naming the item over a describing one.
  const found: { edits: number; primary: boolean }[] = [];
  for (const { stem, endings } of inflections(word)) for (const base of bases) for (const { ending, primary } of endings) {
    if (!base.endsWith(ending)) continue;
    const root = base.slice(0, base.length - ending.length);
    if (root === stem) found.push({ edits: 0, primary });
    else if (fuzzy && stem.length >= 5 && distance(root, stem, 1) <= 1) found.push({ edits: 1, primary });
  }
  return found.sort((a, b) => a.edits - b.edits || Number(b.primary) - Number(a.primary))[0] ?? null;
}
function wordForm(token: string, word: string, fuzzy: boolean): number {
  return inflected(token, word, fuzzy)?.edits ?? -1;
}

export interface RecognizedSearch {
  type?: SearchTaxon;
  brand?: { id: string; label: string; href: string; certain: boolean; types: string[] };
  /** A brand the shopper named that has no products of the named type. */
  missingBrand?: { id: string; label: string };
  /** Spoken or typed words that named nothing in the catalog and were not used as constraints. */
  ignored: string[];
}

// Negation, alternatives and ownership change the request. They are left to the user or the task model.
// „ხომ არ გაქვთ?“ is a polite question, not a negation.
const changesRequest = /(?:^| )(?<!ხომ )(?:არ|ნუ)(?= )|(?:^| )ან(?= |$)|ნაცვლად|გარდა|მაქვს/u;

/** Find the type, brand and model codes the shopper named and ignore conversational words.
 * Unknown words are never dropped silently: they are reported in `ignored`. */
function recognize(index: CatalogSearchIndex, prepared: PreparedIndex, tokens: Term[], fuzzy: boolean) {
  if (tokens.length < 2 || tokens.length > 16) return;
  const said = tokens.map(t => t.raw.toLowerCase()).join(" ");
  if (changesRequest.test(said)) return;
  // „Winstar-ის“: a Latin name with a Georgian ending is one inflected word.
  // Latin input is read both as transliteration („kvadrotsikli“) and as the Georgian keyboard layout („kvadrocikli“).
  const variants = tokens.map(t => /[ა-ჰ]/u.test(t.raw) ? [latin(t.raw.replace(/(?<=[A-Za-z])-(?=[ა-ჰ])/u, ""))]
    : [...new Set([fold(t.raw), latin(georgianKeys(t.raw))])]);
  const forms = variants.map(v => v[0]);
  const formOf = (k: number, word: string, fuzzy: boolean) => Math.max(...variants[k].map(v => wordForm(v, word, fuzzy)));
  const used = new Set<number>();
  // Longest names first, so "საბურავი დისკით" wins over "საბურავი" and "მოტობლოკის დანადგარი" over "მოტობლოკი".
  const names = index.types.flatMap(type => [type.label, ...(type.aliases ?? [])].map(alias => ({ type, words: words(alias) })))
    .sort((a, b) => b.words.length - a.words.length);
  const found = new Map<string, { type: SearchTaxon; primary: boolean }>();
  for (const pass of fuzzy ? [false, true] : [false]) {
    for (const { type, words: parts } of names) {
      for (let i = 0; i + parts.length <= tokens.length; i++) {
        const span = parts.map((_, j) => i + j);
        if (span.some(k => used.has(k) || tokens[k].numeric)) continue;
        // Only the last word of a name can carry a typo; leading words are fixed forms such as „წყლის“.
        if (span.every((k, j) => formOf(k, parts[j], pass && j === parts.length - 1) >= 0)) {
          span.forEach(k => used.add(k));
          // „საბურავების გასაბერად“: a type in the genitive or another oblique case describes a purpose, not the item.
          const last = span.at(-1)!;
          const primary = variants[last].some(v => inflected(v, parts.at(-1)!, pass)?.primary);
          if (!found.has(type.id) || primary) found.set(type.id, { type, primary });
        }
      }
    }
  }
  let named = [...found.values()];
  if (named.length > 1) named = named.filter(n => n.primary);
  if (named.length > 1) return;
  const type = named[0]?.type;

  // A numeric token must name a model or code. A number that names nothing (a budget, an unknown model) stays a constraint.
  let products = type ? prepared.products.filter(p => p.item.typeId === type.id) : prepared.products;
  for (const [k, token] of tokens.entries()) {
    if (!token.numeric) continue;
    const ranked = rank(products, [token]);
    if (!ranked.length) return;
    const ids = new Set(ranked.map(m => m.item.id));
    products = products.filter(p => ids.has(p.item.id)); used.add(k);
  }

  const brandIds = new Set(products.map(p => p.item.brandId).filter(Boolean));
  let brand: { id: string; name: string; certain: boolean } | undefined;
  for (const [k, token] of tokens.entries()) {
    if (used.has(k) || token.numeric) continue;
    const exact = index.brands.find(b => brandIds.has(b.id) && [b.name, b.nameKa].some(n => n && words(n).length === 1 && formOf(k, n, false) === 0));
    if (exact) { brand = { id: exact.id, name: exact.name, certain: true }; used.add(k); break; }
  }
  // A brand the store carries, but not in the named type, is reported rather than silently dropped.
  let missing: { id: string; label: string } | undefined;
  if (!brand && type) for (const [k, token] of tokens.entries()) {
    if (used.has(k) || token.numeric) continue;
    const other = index.brands.find(b => [b.name, b.nameKa].some(n => n && words(n).length === 1 && formOf(k, n, false) === 0));
    if (other) { missing = { id: other.id, label: other.name }; used.add(k); break; }
  }
  // Next to a named type a misheard brand is only offered, so it is guessed in both passes.
  // Alone it is applied, so it waits until ordinary typo correction („hiromki“) had its turn.
  if (!brand && (fuzzy || type)) {
    const scoped = index.products.filter(p => !type || p.typeId === type.id);
    const guesses = tokens.flatMap((token, k) => {
      if (used.has(k) || token.numeric || forms[k].length < 5) return [];
      // A real catalog word („საბურავი“, „ფრეზი“) is not a misheard brand.
      if (prepared.vocabulary.some(v => formOf(k, v.raw, false) === 0)) return [];
      // Applied alone, a guess must be close; offered next to a type, the looser match is enough.
      const guess = likelyBrand(index, scoped, token.raw, !type);
      return guess ? [{ guess, k }] : [];
    });
    if (guesses.length && guesses.every(g => g.guess.id === guesses[0].guess.id)) {
      brand = { id: guesses[0].guess.id, name: guesses[0].guess.name, certain: false };
      guesses.forEach(g => used.add(g.k));
    }
  }
  // An uncertain brand next to a named type is offered, not applied: the type stays the result.
  if (brand && (brand.certain || !type)) products = products.filter(p => p.item.brandId === brand.id);
  if (!products.length) return;

  // Remaining catalog words („ფრეზით“, „დიზელის“) narrow the result only when something still matches.
  const vocabularyWord = (k: number) => prepared.vocabulary.find(v => v.weight >= 80 && formOf(k, v.raw, false) === 0);
  const content = tokens.flatMap((token, k) => {
    if (used.has(k) || token.numeric || forms[k].length < 4) return [];
    const word = vocabularyWord(k);
    return word ? [{ k, word }] : [];
  });
  // Without a type, brand or model, a lone catalog word must name a kind of product („ხერხი“), not describe one („წითელი“).
  if (!type && !brand && !used.size) {
    const kinds = new Set([...index.types.flatMap(t => [t.label, ...(t.aliases ?? [])].flatMap(words)),
      ...index.products.map(p => words(p.name)[0]).filter((w): w is string => Boolean(w))].map(latin));
    content.splice(0, content.length, ...content.filter(({ word }) => kinds.has(latin(word.raw))));
  }
  if (!type && !brand && !used.size && !content.length) return;
  // Before typo correction only a named type or brand is trusted; „hiromki 170F“ is a typo, not filler.
  if (!fuzzy && !type && !brand) return;
  if (content.length) {
    const narrowed = rank(products, content.map(({ word }) => term(word.raw)));
    if (narrowed.length) {
      const ids = new Set(narrowed.map(m => m.item.id));
      products = products.filter(p => ids.has(p.item.id));
      content.forEach(({ k }) => used.add(k));
    } else if (!type && !brand && !used.size) return;
  }
  const typeLabels = new Map(index.types.map(t => [t.id, t.label]));
  const brandTypes = brand ? [...new Set(index.products.filter(p => p.brandId === brand.id).map(p => p.typeId))]
    .map(id => typeLabels.get(id)).filter((label): label is string => Boolean(label)) : [];
  const recognized: RecognizedSearch = {
    ...(type ? { type } : {}),
    ...(brand ? { brand: { id: brand.id, label: brand.name, certain: brand.certain, types: brandTypes,
      href: type ? type.href + "?" + new URLSearchParams({ brand: brand.id }) : "/search?" + new URLSearchParams({ q: brand.name }) } } : {}),
    ...(missing ? { missingBrand: missing } : {}),
    ignored: tokens.filter((_, k) => !used.has(k)).map(t => t.raw),
  };
  return { recognized, matches: products.map(p => ({ item: p.item, score: 0, match: "intent" as const })) };
}

// Compare names only among brands that sell this type. A near tie is ambiguous.
function likelyBrand(index: CatalogSearchIndex, products: SearchDocument[], name: string, strict = false) {
  const available = new Set(products.map(item => item.brandId));
  const typed = translit(fold(name));
  const candidates: { brand: CatalogSearchIndex["brands"][number]; score: number }[] = [];
  for (const brand of index.brands) {
    if (!available.has(brand.id)) continue;
    let score = 0;
    for (const alias of [brand.name, brand.nameKa]) {
      if (!alias) continue;
      const actual = translit(fold(alias));
      if (actual === typed) { score = 1; break; }
      if (typed.length < 5 || actual.length < 5) continue;
      const length = Math.max(typed.length, actual.length);
      const edits = distance(typed, actual, 3);
      if (edits > 2 && (strict || !(edits === 3 && typed.slice(0, 4) === actual.slice(0, 4)))) continue;
      score = Math.max(score, 1 - edits / length);
    }
    if (score >= 0.62) candidates.push({ brand, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (!candidates.length || (candidates[1] && candidates[0].score - candidates[1].score < 0.15)) return;
  return candidates[0].brand;
}

/** Same deterministic matching for server result pages and client suggestions. */
export function searchCatalog(index: CatalogSearchIndex, input: string, options: { agrotrade?: boolean; limit?: number; exact?: boolean; meaning?: string; scope?: string[]; guess?: { type?: string; brand?: string } } = {}): CatalogSearchResult {
  const query = input.trim();
  const result: CatalogSearchResult = { query, products: [], total: 0, correction: null, types: [], categories: [] };
  const tokens = words(query).map(term);
  if (!tokens.length || query.length > MAX_QUERY) return result;
  const prepared = prepare(index);
  let matches = tokens.length <= 12 ? rank(prepared.products, tokens) : [];
  let effective = tokens;
  const agro = options.agrotrade && !options.exact;
  const equipment = agro ? partsQuery(query) : undefined;
  const budget = agro ? farmBudget(query) : undefined;
  const work = agro && !equipment ? farmWork(query) ?? farmWork(georgianKeys(query)) : undefined;
  // Keep a model, part code or tyre size intact instead of broadening it to a whole job.
  const hasCode = agro && /[a-z][-_.]?\d|\d[-_.]?[a-z]|\d[.,]\d+[-x]\d|\d{6}/i.test(query);
  if (hasCode && !matches.length && (work || equipment || knownIntent(query))) return result;
  const local = options.exact || hasCode ? undefined : work ?? knownIntent(query) ??
    (agro && budget !== undefined && /მოტობლოკ/.test(query) && !/ნაწილ|არ მინდა/.test(query) ? "soil" : undefined);
  // Conversational requests: keep what names the catalog, ignore the rest. Exact forms before typo correction.
  const recognizeInto = (fuzzy: boolean) => {
    const found = recognize(index, prepared, tokens, fuzzy);
    if (!found) return;
    matches = found.matches; result.recognized = found.recognized;
    // Earlier clients and reports know a named type with an offered brand as „named-type“.
    if (found.recognized.type && !found.recognized.brand?.certain) result.namedType = { type: found.recognized.type,
      ...(found.recognized.brand ? { brand: { label: found.recognized.brand.label, href: found.recognized.brand.href } } : {}) };
  };
  if (!matches.length && !options.exact && !local) recognizeInto(false);
  if (!matches.length && !options.exact && tokens.length <= 12 && !local) {
    const choices = tokens.map((token) => corrections(token, prepared));
    const changed = choices.filter((choice) => choice.length).length;
    if (changed > 0 && changed <= 2) {
      let combinations: { terms: Term[]; distance: number }[] = [{ terms: [], distance: 0 }];
      tokens.forEach((token, i) => {
        const alternatives = choices[i].length ? choices[i] : [{ term: token, distance: 0 }];
        combinations = combinations.flatMap((combination) => alternatives.map((alternative) => ({
          terms: [...combination.terms, alternative.term], distance: combination.distance + alternative.distance,
        })));
      });
      let best = -Infinity;
      for (const combination of combinations) {
        const found = rank(prepared.products, combination.terms);
        const score = (found[0]?.score ?? -Infinity) - combination.distance * 100;
        if (found.length && score > best) {
          best = score; matches = found.map((match) => ({ ...match, match: "fuzzy" })); effective = combination.terms;
          result.correction = effective.map((token) => token.raw).join(" ");
        }
      }
    }
  }
  if (!matches.length && !options.exact && !local) recognizeInto(true);
  // The search model may name a type or brand the shopper described. Only ids that exist and still have products are used.
  if (!matches.length && !options.exact && !local && options.guess) {
    const type = options.guess.type ? index.types.find(t => t.id === options.guess!.type) : undefined;
    const brand = options.guess.brand ? index.brands.find(b => b.id === options.guess!.brand) : undefined;
    const guessed = (type || brand) ? index.products.filter(p => (!type || p.typeId === type.id) && (!brand || p.brandId === brand.id)) : [];
    if (guessed.length) {
      const typeLabels = new Map(index.types.map(t => [t.id, t.label]));
      matches = guessed.map(item => ({ item, score: 0, match: "intent" }));
      result.recognized = { ...(type ? { type } : {}), ignored: tokens.map(t => t.raw),
        ...(brand ? { brand: { id: brand.id, label: brand.name, certain: false,
          types: [...new Set(index.products.filter(p => p.brandId === brand.id).map(p => typeLabels.get(p.typeId)!))].filter(Boolean),
          href: type ? type.href + "?" + new URLSearchParams({ brand: brand.id }) : "/search?" + new URLSearchParams({ q: brand.name }) } } : {}) };
    }
  }
  const interpret = local === "thick" || local === "thin" || (work && !hasCode);
  const override = interpret && !matches.some(({ item }) =>
    [item.name, item.model, ...item.codes].some(field => field && identifier(field) === identifier(query)));
  if ((!matches.length || override) && !options.exact) {
    const id = local ?? options.meaning;
    if (isIntent(id)) {
      result.intent = id;
      matches = intentProducts(index, id, query, options.scope ?? [], options.agrotrade).map(item => ({ item, score: 0, match: "intent" }));
    }
  }
  if (budget !== undefined) matches = matches.filter(({item}) => item.price !== null && item.price <= budget);
  result.total = matches.length;
  result.types = taxonResults(index.types, matches, "typeId", effective);
  result.categories = taxonResults(index.categories, matches, "categoryId", effective);
  result.products = options.limit === undefined ? matches : matches.slice(0, Math.max(0, options.limit));
  return result;
}
