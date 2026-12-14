export const modelMisses = ["empty/unknown", "empty/unavailable", "empty/skipped"] as const;
export type ModelMiss = typeof modelMisses[number];
export function isModelMiss(value: unknown): value is ModelMiss {
  return modelMisses.some(reason => reason === value);
}

export const searchOrigins = ["home", "catalog", "search", "product", "compare", "task", "other"] as const;
export const searchOutcomes = ["opened", "category", "reformulated", "yes", "partly", "no"] as const;
export type SearchOutcome = typeof searchOutcomes[number];

export function scrubPhrase(value: string) {
  return value.slice(0, 240).normalize("NFKC")
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|@[\p{L}\w.]+/giu, "[…]")
    .replace(/(?:\+?\d[\s().-]*){7,}/gu, "[…]")
    .replace(/(?:მე მქვია|ჩემი (?:სახელი|გვარი|მისამართი|ნომერი)(?:ა| არის)?|ვცხოვრობ|my (?:name|address) is)\s+[^.!?\n]+/giu, "[…]")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
}
export function searchOrigin(path: string): typeof searchOrigins[number] {
  if (path === "/") return "home";
  const part = path.split("/")[1];
  if (part === "p") return "product";
  if (part === "choose") return "task";
  if (part === "catalog" || part === "search" || part === "compare") return part;
  return "other";
}

// Keep agricultural units and price ranges intact. Never log this description.
export function scrubPlot(text:string) {
  return text.slice(0,1600).normalize("NFC")
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|@[\p{L}\w.]+/giu,"[…]")
    .replace(/(?<!\d)\+?(?:\d[\s().-]*){9,}(?!\d)/gu,"[…]")
    .replace(/(?:მე მქვია|ჩემი (?:სახელი|გვარი|მისამართი|ნომერი)(?:ა| არის)?|ვცხოვრობ|my (?:name|address) is)\s+[^,.!?\n]+/giu,"[…]")
    .replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
}
