import { productImages } from "../../../lib/catalog/product-presentation";
import type { Catalog, Product } from "../../../lib/catalog/types";
import { formatPrice } from "../../../lib/format";
import type { Advice } from "./advice";
import type { Answer, Example, Visual } from "./visit";

const names: Record<Example, string> = {
  tractor: "მინიტრაქტორი", quad: "კვადროციკლი", rider: "დასაჯდომი სათიბი", walk: "მოტობლოკი",
};
const shapes = (ids: Example[]): Visual[] => ids.map(id => ({ kind: "example", id, label: names[id] }));
const seated: Example[] = ["tractor", "quad", "rider"];
const informal = /არა[ა]*[,\s]+(?:კაცო|რაა|კაცურად)|აუ[, ]|კაი[, ]|😄|😂/u;

// Only the order of the last rendered group matters, never a new search ranking.
export function pointedIndex(q: string, count: number) {
  if (!count || /არც *ერთ|(?:შუა|მეორე|პირველ|მესამე|მარცხ|მარჯვ).{0,14}(?:არა|არ მინდა)|(^|\s)არა[,\s]+ეგ/u.test(q)) return;
  const indices = new Set<number>();
  if (/მარცხენა|მარცხნივ|პირველ(?:ი|ს|ის|ია)?(?:[ ,.!?]|$)|^1[.! ]*$/.test(q)) indices.add(0);
  if (/მარჯვენა|მარჯვნივ|ბოლო(?:ს? რომ|ა|საა|[ ,.!?]|$)/.test(q)) indices.add(count - 1);
  if (/მეორე(?:ს|ა)?(?:[ ,.!?]|$)|^2[.! ]*$/.test(q)) indices.add(1);
  if (/მესამე(?:ს|ა)?(?:[ ,.!?]|$)|^3[.! ]*$/.test(q)) indices.add(2);
  if (/შუაში|შუა(?:ს|ზე|[ ,.!?]|$)|შუათან/.test(q) && !/რიგ|ნაკვეთ|გზის|მიწის/.test(q)) {
    if (count !== 3) return -1;
    indices.add(1);
  }
  if (!indices.size) return;
  const [i] = indices;
  return indices.size === 1 && i < count ? i : -1;
}

const path = (p: Product) => "/p/" + p.slug;
function card(p: Product, media: ReadonlySet<string>): Visual {
  const image = productImages(p.media, media).find(i =>
    /^\/media\/[\p{L}0-9_./() -]+$/u.test(i.src) && !i.src.includes(".."));
  return { id: p.id, kind: "product", label: p.name, href: path(p), image: image?.src ?? null };
}

function samples(type: string, catalog: Catalog, media: ReadonlySet<string>) {
  const group = catalog.products.filter(p => p.visible && p.product_type === type
    && p.availability.status !== "out_of_stock"
    && (type !== "ATV" || !/საბავშვო/.test(p.name)));
  const examples: Visual[] = [];
  const seen = new Set<string>();
  // Prefer photos of different models over colour variants. These are illustrations
  // of a category, not a ranking by price or a recommendation.
  for (const p of group) {
    const item = card(p, media);
    const model = p.variant_group || p.model || p.name;
    if (item.kind !== "product" || !item.image || seen.has(item.image) || seen.has(model)) continue;
    seen.add(model);
    seen.add(item.image);
    examples.push(item);
    if (examples.length === 3) break;
  }
  if (examples.length) return examples;
  if (type === "MOTOBLOCK") return shapes(["walk"]);
  if (type === "ATV") return shapes(["quad"]);
  return group.slice(0, 3).map(p => card(p, media));
}

function category(ctx: Advice, type: string, text: string, catalog: Catalog, media: ReadonlySet<string>): Answer {
  const link = ctx.types.find(t => t.id === type);
  const visuals = samples(type, catalog, media);
  return { text, links: link ? [{ label: link.label, href: link.href }] : [], visuals };
}

// Resolve a gesture or a correction before asking a language model. No client
// labels, image URLs, product prices, model-generated paths or stock claims.
export function visualAnswer(ctx: Advice, catalog: Catalog, media: ReadonlySet<string>): Answer | null {
  const { question: q, shown, previous } = ctx;
  if (ctx.current.length) return null;
  const seat = /დაჯდ|ჯდები|ზიხარ|დაჯდომ|დასაჯდომ|სკამი|სავარძ|საჯდომ/.test(q)
    && !/არ (?:ჯდები|ზიხარ|დაჯდ)|(?:სკამი|საჯდომი|სავარძელი) არ/.test(q);
  const tractor = /ტრაქტორ/.test(q);
  const machine = /მოტობლოკ|ტრაქტორ|კვადრო/.test(previous) ||
    shown.some(id => id === "walk" || catalog.products.some(p => p.visible && p.id === id && p.product_type === "MOTOBLOCK"));
  const casual = informal.test(q);
  const identify = (text: string): Answer => ({ text, links: [], visuals: shapes(seated) });
  if ((tractor || machine || /ზედ|ზემოდან/.test(q)) && seat && !/კვადრო|სათიბ/.test(q)) {
    return identify(casual ? "ააა, მივხვდი… აბა, ამათგან რომელს ჰგავს?" : "ამ სამიდან რომელს ჰგავს?");
  }
  if (shown.length && /არც *ერთ|ეგ არაა|ეგ არ არის|სულ სხვა|ესენი არა/.test(q) && !/კვადრო|სათიბ|ტრაქტორ/.test(q)) {
    return { text: casual ? "მაშინ სულ სხვაგან წავსულვარ. კიდევ რა გახსოვს, როგორ გამოიყურებოდა?"
      : "კიდევ რა გახსოვს, როგორ გამოიყურებოდა?", links: [] };
  }
  if (shown.length && /კვადრო|\batv\b/i.test(q) && !/არ მინდა|არ არის|არაა|ფას|ღირს|რომელი|რისთვის/.test(q)) {
    return category(ctx, "ATV", casual ? "ააა, კვადროციკლს ამბობ!" : "ჰო, ეს კვადროციკლია.", catalog, media);
  }
  if (tractor && /პატარა|ტრაქტორივით|ტრაქტორს ჰგავს/.test(q)
      && !/მინი[ -]?ტრაქტორ|ტრაქტორ.{0,9} არ |არ მინდა|არ მჭირდება|კვადრო|სათიბ|საბურავ|ნაწილ/.test(q)) {
    const knowsWork = /მიწ|ხვნა|დასამუშავ|ტვირთ|მისაბმელ|ბოსტან|ვენახ/.test(q);
    const line = knowsWork ? "მოტობლოკს ხომ არ გულისხმობ?"
      : "პატარა ტრაქტორივით რომაა, ალბათ მოტობლოკს გულისხმობ. მიწის დასამუშავებლად გინდა თუ მისაბმელით ტვირთის სატარებლად?";
    return category(ctx, "MOTOBLOCK", line, catalog, media);
  }
  const index = pointedIndex(q, shown.length);
  if (index === -1) return { text: "რომელს ამბობ? შეგიძლია პირდაპირ სურათსაც დააჭირო.", links: [],
    visuals: shown.flatMap((id): Visual[] => {
      if (Object.hasOwn(names, id)) return shapes([id as Example]);
      const p = catalog.products.find(p => p.visible && p.id === id);
      return p ? [card(p, media)] : [];
    }) };
  const selected = index === undefined ? undefined : shown[index];
  const named = shown.find(id => Object.hasOwn(names, id) && names[id as Example] === q);
  const key = selected ?? named;
  if (key && Object.hasOwn(names, key)) {
    if (key === "quad") return category(ctx, "ATV", "ჰო, ეს კვადროციკლია.", catalog, media);
    if (key === "walk") return category(ctx, "MOTOBLOCK", "ეს მოტობლოკია.", catalog, media);
    return { text: "ეს " + names[key as Example] + "ა. ამ ტიპის მოდელს ჩვენს კატალოგში ახლა ვერ ვპოულობ.",
      links: [], visuals: shapes([key as Example]) };
  }
  if (key || (shown.length === 1 && !Object.hasOwn(names, shown[0]) && /^(?:ეს |ის |მაგის |ამის |ეგ )?(?:რა ღირს|რამდენი ღირს|ფასი)/.test(q))) {
    const p = catalog.products.find(p => p.visible && p.id === (key ?? shown[0]));
    if (!p) return { text: "ეს მოდელი კატალოგში ვეღარ ვიპოვე.", links: [] };
    if (ctx.pointed && /რამდენ|როგორ|რატომ|გამოდგ|მოერგ|რისთვის|ძალა|სიმძლავრ|იწონ|სიგან/.test(q)
      && !/ფას|ღირს|ლარ/.test(q)) return null;
    const price = formatPrice(p.price.promo ?? p.price.base);
    const cost = /ფას|ღირს|ლარ/.test(q) ? (price ? " ფასი " + price + "-ია." : " ფასი ჯერ დასაზუსტებელია.") : "";
    const stock = p.availability.status === "out_of_stock" ? " ახლა მარაგში არ გვაქვს." : "";
    return { text: p.name + "." + cost + stock, links: [], visuals: [card(p, media)] };
  }
  if (shown.length && machine && !/კვადრო|ქვადრო|მინი[ -]?ტრაქტორ|სათიბ/.test(q)
    && /ეგ არა|არაა ეგ|არა კაცო[.!… ]*$|^(?:არა|არაა)[.!… ]*$/.test(q)) {
    return { text: casual ? "ააა, მოიცა… როგორ გამოიყურებოდა?" : "როგორ გამოიყურებოდა, რა გახსოვს?", links: [] };
  }
  return null;
}

export function illustrate(answer: Answer, ctx: Advice, catalog: Catalog, media: ReadonlySet<string>): Answer {
  if (ctx.current.length || answer.limited || answer.visuals?.length) return answer;
  const link = answer.links[0];
  const product = link && catalog.products.find(p => p.visible && path(p) === link.href);
  if (product) return { ...answer, links: [], visuals: [card(product, media)] };
  if (ctx.pointed && !link) return { ...answer, visuals: [card(ctx.pointed, media)] };
  const type = ctx.types.find(t => t.href === link?.href);
  if (type) return { ...answer, visuals: samples(type.id, catalog, media) };
  if (!link && !/არა|არ არის|არ გინდა/.test(answer.text)) {
    const mentioned = [/მოტობლოკ/.test(answer.text) && "MOTOBLOCK", /კვადროციკლ/.test(answer.text) && "ATV"]
      .filter((t): t is string => !!t);
    if (mentioned.length === 1) return category(ctx, mentioned[0], answer.text, catalog, media);
  }
  return answer;
}
