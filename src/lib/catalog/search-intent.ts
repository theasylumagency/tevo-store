import { farmBudget } from "./agrotrade-search";
import { DECISION_TASKS, getDecisionTask } from "../decisions/tasks";
import type { CatalogSearchIndex } from "./search";

export const SEARCH_VERSION = "ka-5";
export const searchProductIdPattern = /^(?:at-\d{1,12}|p-[a-f0-9]{32})$/;
export const MAX_QUERY = 240;
// Leave network and catalog lookup time outside the model's time budget.
export const AGROTRADE_INTENT_TIMEOUT_MS = 6000;
export const intents = [...DECISION_TASKS.map(t => t.id), "thick", "thin", "plough", "compare"] as const;
export const isIntent = (value: unknown): value is string => typeof value === "string" && intents.includes(value);
export function intentLabel(id: string) {
  return getDecisionTask(id)?.title ?? ({ thick: "მსხვილღერძიანი მოტობლოკები", thin: "წვრილღერძიანი მოტობლოკები",
    plough: "გუთნები", compare: "შენი შერჩეული ვარიანტები" } as Record<string, string>)[id];
}

export function knownIntent(query: string) {
  const q = query.toLowerCase();
  if (/არ (მინდა|მჭირდება|ვეძებ)|ნუ შემომთავაზ/.test(q)) return;
  if (/რომელი|რომელია|შევადარო/.test(q) && /აქედან|ამათგან|ამათ შორის|გამომდგარი|ჯობია/.test(q)) return "compare";
  if (/გუთან/.test(q) && !/გუთანი (უკვე )?მაქვს/.test(q)) return "plough";
  if (/მსხვილ[\s-]*ღერძ/.test(q)) return "thick";
  if (/წვრილ[\s-]*ღერძ/.test(q)) return "thin";
  if (/მაქვს.*(?:ნაწილ|საბურავ|ფრეზ)|ნაწილ.*მჭირდება/.test(q)) return "parts";
  if (/მოტობლოკი (?:უკვე )?მაქვს[.!? ]*$/.test(q)) return;
  if (/სახნავ|გადასა?ხ[ნბ]|გადასახვნ|გადახვნ|გასაფხვიერ|დასაფრეზ|მიწ.{0,15}დამუშავ/.test(q)) return "soil";
  if (/ბალახ.{0,24}(გა[ვს]?კრიჭ|გასაკრეჭ|მოთიბ|გასათიბ)/.test(q)) return "grass";
  if (/წყლ?ის?.{0,22}(გადატუმბ|ამოსატუმბ)|ამოვტუმბ/.test(q)) return "water";
  if (/შესაწამლ|შესასხურებ/.test(q)) return "spray";
  if (/დენი.{0,14}(მეთიშ|არმაქვს|არ მაქვს)/.test(q)) return "power";
}

// Numeric identifiers, recognised brands and explicit preferences survive interpretation.
export function intentProducts(index: CatalogSearchIndex, id: string, query: string, scope: string[], agrotrade = false) {
  const types = getDecisionTask(id, agrotrade)?.types ?? [];
  const q = query.toLowerCase();
  const tokens = new Set(q.split(/[^\p{L}\p{N}.-]+/u));
  const budget = q.match(/(\d+(?:[.,]\d+)?)\s*(?:ლარამდე|₾\s*[-–]?მდე)/);
  const ceiling = agrotrade ? farmBudget(query) : budget ? Number(budget[1].replace(",", ".")) : undefined;
  const hp = q.match(/(\d+(?:[.,]\d+)?)\s*[-–]?\s*(?:ცხ\.?\s*ძ|ცხენის|ცხენიან)/);
  const models = index.products.filter(p => p.model && tokens.has(p.model.toLowerCase())).map(p => p.model);
  const brands = index.brands.filter(b => [b.name, b.nameKa].some(name => name && q.includes(name.toLowerCase())));
  const candidates = new Set(scope);
  return index.products.filter(p => {
    if (id !== "plough" && id !== "parts" && ((models.length && !models.includes(p.model)) || (brands.length && !brands.some(b => b.id === p.brandId)))) return false;
    if (ceiling !== undefined && (p.price === null || p.price > ceiling)) return false;
    if (hp && id !== "parts" && id !== "plough" && p.powerHp !== Number(hp[1].replace(",", "."))) return false;
    if (id === "compare") return candidates.has(p.id);
    if (id === "plough") return p.typeId === "AGRI_ATTACHMENT" && p.name.includes("გუთან");
    if (id === "thick" || id === "thin") return p.typeId === "MOTOBLOCK" && p.shaft === (id === "thick" ? "მსხვილღერძიანი" : "წვრილღერძიანი");
    if (agrotrade && id === "grass" && /გაზონ/.test(q)) return p.typeId === "LAWN_MOWER";
    return types.includes(p.typeId);
  });
}

export function contextIds(raw?: string) {
  return [...new Set((raw ?? "").split(",").filter(id => searchProductIdPattern.test(id)))].slice(0, 250);
}

export function canAskModel(query: string) {
  return query.length <= MAX_QUERY && query.trim().split(/\s+/).length >= 2
    && !/მოტობლოკი (?:უკვე )?მაქვს[.!? ]*$/.test(query) && !/[a-z]+\d|\d+[a-z]|\d{5}/i.test(query);
}
