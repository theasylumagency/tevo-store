import { scrubPhrase } from "../../../lib/analytics/search-sample";
import type { Product } from "../../../lib/catalog/types";
import { readingOf } from "./measurement";

export type Turn = { user: string; answer: string; scope: string };
export type PageProduct = { id: string; type: string; weight?: string; size?: string; plough?: boolean };
export type Example = "tractor" | "quad" | "rider" | "walk";
export type Visual =
  | { kind: "example"; id: Example; label: string }
  | { kind: "product"; id: string; label: string; href: string; image: string | null };
export type Answer = { text: string; links: { label: string; href: string }[]; visuals?: Visual[]; limited?: boolean };
export const homeQuestion = "ერთი გამახსენე, რისთვის შემოვედით მაღაზიაში?";
export const maxTurns = 6;
export const lifetime = 30 * 60 * 1000;

// Share only the short public facts needed for the first, unpaid question.
export function productContext(p: Product): PageProduct | undefined {
  const type = p.product_type;
  const base = { type, id: p.id };
  if (type === "MOTOBLOCK") {
    const matches = p.specs.filter(s => s.key === "weight_kg");
    const weight = matches.length === 1 && readingOf(matches[0], "კგ");
    return weight ? { ...base, weight: String(weight.value).replace(".", ",") } : base;
  }
  if (type === "TIRE") {
    const size = p.reviewed_fitment?.tire || p.specs.find(s => s.key === "dimensions")?.value;
    return { ...base, size: size?.trim().match(/^\d+(?:[.,]\d+)?\s*[-–]\s*\d+$/u)?.[0].replace(/\s*[-–]\s*/, "-") };
  }
  if (type === "AGRI_ATTACHMENT") return { ...base, plough: p.name.includes("გუთან") };
  if (type === "WATER_PUMP") return base;
}

export function opening(p: PageProduct | undefined, history: Turn[]) {
  if (!p) return homeQuestion;
  const said = history.map(t => t.user.toLowerCase()).join(" ");
  if (p.type === "MOTOBLOCK") {
    const rows = /ვენახ|რიგებ|რიგთა|ვაზებ/.test(said) && !/ვენახ\p{L}* (?:კი )?არ|არ [^.!?]{0,22}ვენახ/u.test(said);
    if (rows && !/მოსაბრუნ|შემობრუნ/.test(said)) {
      const width = /(?:რიგ|ვაზ|ვენახ)[^.?!]{0,42}\d+(?:[.,]\d+)?\s*(?:სმ|მეტრ|მ(?:\s|$))/.test(said)
        || /\d+(?:[.,]\d+)?\s*(?:სმ|მეტრ|მ\s)[^?!]{0,28}(?:რიგ|ვაზ)/.test(said);
      return width ? "რიგის ბოლოში მოსაბრუნებლად რამდენი ადგილი გრჩება?"
        : "რიგებს შორის ყველაზე ვიწრო ადგილას რამდენი გრჩება თავისუფალი?";
    }
    if (/ვატარებ|გადამაქვს|წამოვიღებ|ადგილზე ვტოვებ|იქვე (?:ვტოვებ|დავტოვებ)|ავტვირთ|ჩავტვირთ/.test(said))
      return "შესასვლელში ყველაზე ვიწრო ადგილი გაზომე? ფრეზის სამუშაო სიგანე და ბორბლებიანი მოტობლოკის სიგანე შეიძლება განსხვავდებოდეს.";
    return p.weight ? "ამას ხშირად ხომ არ მოგიწევს გადატანა? წონად " + p.weight + " კგ უწერია."
      : "ადგილზე დატოვებ ხოლმე თუ ყოველ ჯერზე უნდა წაიღო და წამოიღო?";
  }
  if (p.type === "TIRE") {
    if (/ერთ(?:ს|ი საბურავი|ი საბურავის) ვცვლი|ერთი (?:გამიფუჭდა|დამიზიანდა)/.test(said)) return "მეორე საბურავი რა დღეშია? პროტექტორი რამდენად აქვს გაცვეთილი?";
    return p.size ? "თუ ძველს ცვლი, იმასაც " + p.size + " აწერია გვერდზე?" : "ძველი საბურავის გვერდზე რა ზომა წერია?";
  }
  if (p.type === "WATER_PUMP") return /მდინარ|ჭიდან|ჭაში|არხიდან|რეზერვუარ|ტბიდან/.test(said)
    ? "წყლის ზედაპირსა და იმ ადგილს შორის, სადაც წყალი უნდა მიიყვანო, სიმაღლეში რამხელა სხვაობაა?"
    : "წყალი საიდან უნდა ამოიყვანო და სადამდე მიგყავს?";
  if (p.plough && /(?:მაქვს|ჩემი|მყავს)/.test(said) && /\d{2,4}[a-z]/i.test(said))
    return "შენს მოტობლოკს გუთნის სამაგრი მოჰყვა? შეერთების ტიპსაც გადავამოწმებდი.";
  return "ამას რომელ მოტობლოკზე აპირებ დაყენებას?";
}

export function cleanTurn(value: unknown): Turn | null {
  if (!value || typeof value !== "object") return null;
  const t = value as Partial<Turn>;
  if (typeof t.user !== "string" || typeof t.answer !== "string" || typeof t.scope !== "string") return null;
  return { user: scrubPhrase(t.user), answer: scrubPhrase(t.answer), scope: scrubPhrase(t.scope).slice(0, 100) };
}

export function readVisit(data: string | null, now: number): Turn[] {
  try {
    const value = JSON.parse(data || "null");
    if (!value || !Number.isFinite(value.time) || value.time > now || now - value.time >= lifetime || !Array.isArray(value.turns)) return [];
    return value.turns.slice(-maxTurns).map(cleanTurn).filter(Boolean);
  } catch { return []; }
}
