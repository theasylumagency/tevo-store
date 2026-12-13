import type { Product } from "@/lib/catalog/types";
import type { SearchParams } from "@/lib/catalog/filters";

export type Plot = "rows" | "open";
export type Soil = "worked" | "first" | "unknown";
export type Measure = "width" | "depth" | "budget";
export type Input = Measure | "spacing" | "margin" | "span" | "minBudget";
export type Answers = Record<Input, string> & { plot: Plot; soil: Soil };
export const initialPlot: Answers = {
  plot: "rows", soil: "unknown", width: "", depth: "", budget: "", minBudget:"", spacing: "", margin: "", span: "",
};
type Measurements = Record<Measure, number | null>;
export type ModelFacts = Measurements & { id: string; weight: number | null; horsepower?:number|null; mini?:boolean };
export const guidePath = "/choose/soil";

export function plotHref(input: Answers) {
  const params = new URLSearchParams();
  for (const [key,value] of Object.entries(input)) if (value.trim()) params.set(key,value.trim());
  return guidePath + "?" + params.toString() + "#task-products";
}

export function readPlot(params: SearchParams): Answers | null {
  if (params.plot !== "rows" && params.plot !== "open") return null;
  const value = (v: string | string[] | undefined) => v === undefined ? "" : typeof v === "string" && v.length <= 12 ? v : "?";
  return {
    plot: params.plot, soil: params.soil === "worked" || params.soil === "first" ? params.soil : "unknown",
    width: value(params.width), depth: value(params.depth), budget: value(params.budget), minBudget:value(params.minBudget),
    spacing: value(params.spacing), margin: value(params.margin), span: value(params.span),
  };
}

export type Limits = Measurements & { span: number | null; minBudget:number|null };
type Validation = { values: Limits; error?: never } | { values: null; error: string };
const labels: Record<Input, string> = {
  width: "სამუშაო სიგანე", depth: "სიღრმე", budget: "ბიუჯეტი", spacing: "რიგებს შორის მანძილი",
  margin: "თითოეულ მხარეს დასატოვებელი ადგილი", span: "ნაკვეთის სიგანე", minBudget:"მინიმალური ფასი",
};
export function validatePlot(input: Answers): Validation {
  const numbers: Record<Input, number | null> = {
    width:null, depth:null, budget:null, minBudget:null, spacing:null, margin:null, span:null,
  };
  for (const key of Object.keys(numbers) as Input[]) {
    const raw = input[key].trim().replace(",",".");
    const text = (key==="budget" || key==="minBudget") && /^\d{1,3}(?:\s\d{3})+(?:\.\d{1,2})?$/.test(raw) ? raw.replace(/\s/g,"") : raw;
    if (!text) continue;
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text) || (key !== "margin" && Number(text) <= 0)) {
      return {values:null,error:labels[key] + " გადაამოწმე. ჩაწერე " + (key==="margin" ? "ნული ან " : "") + "დადებითი რიცხვი, მძიმის შემდეგ მაქსიმუმ ორი ციფრით."};
    }
    if (key==="spacing" || key==="width" || key==="margin") {
      const error=checkCentimetres(Number(text),key);
      if (error) return {error,values:null};
    }
    numbers[key] = Number(text);
  }
  const {spacing, margin, span, width, depth, budget,minBudget} = numbers;
  if (minBudget && budget && minBudget>budget) return {values:null,error:"მინიმალური ფასი მაქსიმალურს აღემატება. შეამოწმე თანხები."};
  const calculate = spacing!==null || margin!==null;
  if ((calculate && (input.plot!=="rows" || width!==null)) || (span!==null && input.plot!=="open")) {
    return {values:null, error:"აირჩიე სიგანის მითითების ერთი გზა."};
  }
  if (calculate) {
    if (spacing===null) return {values:null,error:"მიუთითე რიგებს შორის მანძილიც."};
    if (margin===null) return {values:null,error:"მიუთითე, რამდენ სანტიმეტრს ტოვებ თითოეულ მხარეს."};
    const free = (Math.round(spacing * 100) - 2 * Math.round(margin * 100)) / 100;
    if (free<=0) return {values:null,error:"ორივე მხარის გამოკლების შემდეგ სამუშაო ზოლი აღარ რჩება. გადაამოწმე ზომები."};
    return {values:{width:free, depth, budget, minBudget,span}};
  }
  return {values:{width, depth, budget, minBudget,span}};
}

export function checkCentimetres(n:number,key:"spacing"|"width"|"margin") {
  if (!Number.isFinite(n)) return "მანძილი რიცხვით მიუთითე, მაგალითად 80 სმ ან 0,8 მეტრი.";
  if (n<0) return "მანძილი უარყოფითი ვერ იქნება.";
  if (!n && key!=="margin") return "სიგანე ნულზე მეტი უნდა იყოს.";
  if (key!=="margin" && n>0 && n<1) return "აქ სანტიმეტრებია. თუ "+String(n).replace(".",",")+" მეტრს გულისხმობ, ჩაწერე "+Number((n*100).toFixed(2))+" სმ.";
  if (n>1000) return "ზომა 10 მეტრს აღემატება. გადაამოწმე ერთეული ან მიუთითე ღია ნაკვეთის სიგანე მეტრებში.";
}

export function limits(input: Answers) {
  return validatePlot(input).values;
}

/** Width is the largest published working span, never chassis clearance.
 * Depth uses the upper end of the stated range, not a promise in a particular soil. */
function maximum(product: Product, key: string, units = ["სმ","cm"]) {
  const spec = product.specs.find(s=>s.key===key);
  if (!spec || (spec.unit && !units.includes(spec.unit.trim().toLowerCase()))) return null;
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
      weight:maximum(p,"weight_kg",["კგ","kg"]),horsepower:maximum(p,"power_hp",["ცხ.ძ.","ცხ.ძ","hp"]),mini:/მინი|mini/i.test(p.name),
      budget:price!==null && Number.isFinite(price) && price>0 ? price : null };
  });
}

export type Preference="strength"|"weight"|"large"|"standard";
export function selectPlot(models: ModelFacts[], answers: Answers, preference:Preference="standard") {
  const values = limits(answers);
  if (!values) return null;
  const {width, depth, budget, minBudget, span} = values;
  const rows = answers.plot==="rows";
  const matches = models.filter(m=>
    m.width!==null && (width===null || (rows ? m.width<=width : m.width>=width)) &&
    (span===null || m.width<=Math.round(span*100)) &&
    (depth===null || (m.depth!==null && m.depth>=depth)) &&
    (budget===null || (m.budget!==null && m.budget<=budget)) &&
    (minBudget===null || (m.budget!==null && m.budget>=minBudget)) &&
    (preference==="standard" || !m.mini) &&
    (preference!=="strength" || !!m.horsepower) && (preference!=="weight" || !!m.weight)
  );
  const tie=(a:ModelFacts,b:ModelFacts)=>preference==="strength" ? (b.horsepower??0)-(a.horsepower??0) :
    preference==="weight" ? (b.weight??0)-(a.weight??0) : 0;
  if (span!==null) {
    return matches.sort((a,b)=>passes(span,a.width!)-passes(span,b.width!) || tie(a,b) || byPrice(a,b));
  }
  // With a limit, present the closest published spans first. Without one, show
  // narrower implements between rows and wider ones for an open plot.
  const direction = (rows === (width===null)) ? 1 : -1;
  matches.sort((a,b)=> (rows && width!==null ? b.width!-a.width! : 0) || tie(a,b) ||
    direction*(a.width!-b.width!) || byPrice(a,b));
  return matches;
}

/** Ideal parallel strips, no overlap, no assumptions about speed or turning. */
export function passes(span: number, width: number) {
  return Math.ceil(Math.round(span * 100) / width);
}

type Reason = "price" | "width" | "passes" | "weight";
export type Highlight = { model: ModelFacts; reasons: Reason[] };
const byPrice = (a: ModelFacts,b: ModelFacts) => (a.budget??Infinity)-(b.budget??Infinity);
const byWeight = (a: ModelFacts,b: ModelFacts) => (a.weight??Infinity)-(b.weight??Infinity);

/** Show distinct trade-offs among matches. A tie never favors a more expensive model. */
export function highlights(matches: ModelFacts[], values: Limits, plot: Plot) {
  const picks = new Map<string,Highlight>();
  const add = (model: ModelFacts | undefined, reason: Reason) => {
    if (!model) return;
    const item = picks.get(model.id) ?? {model,reasons:[]};
    item.reasons.push(reason);
    picks.set(model.id,item);
  };
  const {span,width} = values;
  const byCoverage = (a: ModelFacts,b: ModelFacts) => {
    if (span!==null) return passes(span,a.width!)-passes(span,b.width!);
    return plot==="rows" && width===null ? 0 : b.width!-a.width!;
  };
  const priced = matches.filter(m=>m.budget!==null);
  add(priced.sort((a,b)=>byPrice(a,b)||byCoverage(a,b)||byWeight(a,b))[0],"price");
  if (plot==="open" || width!==null) {
    add([...matches].sort((a,b)=>byCoverage(a,b)||byPrice(a,b)||byWeight(a,b))[0],span===null?"width":"passes");
  }
  const weighed = matches.filter(m=>m.weight!==null);
  add(weighed.sort((a,b)=>byWeight(a,b)||byPrice(a,b)||byCoverage(a,b))[0],"weight");
  return [...picks.values()];
}

/** Find the smallest change to just one constraint that returns a real result.
 * A measured gap between rows is never widened to force a match. */
export function adjustments(models: ModelFacts[], input: Answers) {
  const values = limits(input);
  if (!values || selectPlot(models,input)?.length) return [];
  return (["budget","depth","width"] as const).flatMap(key=>{
    const current = values[key];
    if (current===null || (key==="width" && input.plot==="rows")) return [];
    const others = selectPlot(models,{...input,[key]:""})!;
    const candidates = others.map(m=>m[key]).filter(v=>v!==null);
    if (!candidates.length) return [];
    const target = key==="budget" ? Math.min(...candidates) : Math.max(...candidates);
    const next = {...input,[key]:String(target)};
    const count = selectPlot(models,next)?.length;
    return count ? [{key, target, next, count}] : [];
  });
}

export const soilTip: Record<Soil,string> = {
  first:"ხვნისთვის დააზუსტე, რომელი გუთანი ერგება მოდელს და რა ღირს ის.",
  worked:"გაფხვიერებისთვის შეადარე ფრეზის სიგანე და სიღრმე. გადაამოწმე, რამდენი ფრეზი მოჰყვება მოდელს.",
  unknown:"შეგიძლია დაიწყო მხოლოდ ნაკვეთის ზომით ან ბიუჯეტით.",
};
