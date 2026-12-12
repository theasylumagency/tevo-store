import type { Product } from "@/lib/catalog/types";
import type { SearchParams } from "@/lib/catalog/filters";

export type Plot = "rows" | "open";
export type Soil = "worked" | "first" | "unknown";
export type Answers = { plot: Plot; soil: Soil; width: string; depth: string; budget: string };
export const initialPlot: Answers = { plot: "rows", soil: "unknown", width: "", depth: "", budget: "" };
export type Measure = "width" | "depth" | "budget";
export type Measurements = Record<Measure, number | null>;
export type ModelFacts = Measurements & { id: string };

export function readPlot(params: SearchParams): Answers | null {
  if (params.plot !== "rows" && params.plot !== "open") return null;
  const value = (v: string | string[] | undefined) => v === undefined ? "" : typeof v === "string" && v.length <= 12 ? v : "?";
  return {
    plot: params.plot, soil: params.soil === "worked" || params.soil === "first" ? params.soil : "unknown",
    width: value(params.width), depth: value(params.depth), budget: value(params.budget),
  };
}

export function limits(input: Answers): Measurements | null {
  const values: Measurements = {width:null, depth:null, budget:null};
  for (const key of ["width","depth","budget"] as const) {
    const raw = input[key].trim().replace(",",".");
    const text = key==="budget" && /^\d{1,3}(?:\s\d{3})+(?:\.\d{1,2})?$/.test(raw) ? raw.replace(/\s/g,"") : raw;
    if (!text) continue;
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text) || Number(text) <= 0) return null;
    values[key] = Number(text);
  }
  return values;
}

/** Width is the largest published working span, never chassis clearance.
 * Depth uses the upper end of the stated range, not a promise in a particular soil. */
function maximum(product: Product, key: string) {
  const spec = product.specs.find(s=>s.key===key);
  if (!spec || (spec.unit && !["სმ","cm"].includes(spec.unit.trim().toLowerCase()))) return null;
  const min = spec.num;
  const max = spec.num_max ?? min;
  if (!min || !max || !Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) return null;
  return max;
}

export function plotFacts(products: Product[]): ModelFacts[] {
  return products.filter(p=>p.visible && p.product_type==="MOTOBLOCK" && p.availability.status!=="out_of_stock").map(p=>{
    const width = maximum(p,"working_width_cm");
    // Two legacy 12 cm entries await verification. Do not silently turn 12 into 120.
    const disputed = width===12 && (p.legacy_wp_id===7172 || p.legacy_wp_id===7514 ||
      p.model==="MQ170-4" || p.model==="HM1050G-D");
    const price = p.price.promo ?? p.price.base;
    return { id:p.id, width:disputed ? null : width, depth:maximum(p,"working_depth_cm"),
      budget:price!==null && Number.isFinite(price) && price>0 ? price : null };
  });
}

export function selectPlot(models: ModelFacts[], answers: Answers) {
  const values = limits(answers);
  if (!values) return null;
  const {width, depth, budget} = values;
  const rows = answers.plot==="rows";
  const matches = models.filter(m=>
    m.width!==null && (width===null || (rows ? m.width<=width : m.width>=width)) &&
    (depth===null || (m.depth!==null && m.depth>=depth)) &&
    (budget===null || (m.budget!==null && m.budget<=budget))
  );
  // With a limit, present the closest published spans first. Without one, show
  // narrower implements between rows and wider ones for an open plot.
  const direction = (rows === (width===null)) ? 1 : -1;
  matches.sort((a,b)=> direction*(a.width!-b.width!) || (a.budget??Infinity)-(b.budget??Infinity));
  return matches;
}

export const soilTip: Record<Soil,string> = {
  first:"პირველად დასამუშავებელი მიწისთვის გადაამოწმე, რომელი გუთანი ერგება მოდელს და შედის თუ არა ფასში.",
  worked:"გაფხვიერებისთვის შეადარე ფრეზის სიგანე და სიღრმე. გადაამოწმე, რამდენი ფრეზი მოჰყვება მოდელს.",
  unknown:"თუ ნიადაგის მდგომარეობაში დარწმუნებული არ ხარ, შეგიძლია მხოლოდ სიგანე ან ბიუჯეტი მიუთითო.",
};
