import { formatPrice } from "@/lib/format";
import { fromTetri, toTetri } from "@/lib/money";
import { plantingNames, type PlotContext } from "./plot-context";
import type { Product } from "@/lib/catalog/types";
import type { SearchParams } from "@/lib/catalog/filters";

export type Plot = "rows" | "open";
export type Soil = "worked" | "first" | "unknown";
export type Measure = "width" | "depth" | "budget";
export type Input = Measure | "spacing" | "margin" | "span" | "minBudget";
// Only these validated, non-text facts cross the boundary to the calculator.
type Work = { land?:string; portion?:string; partial?:"1"; years?:string; hard?:"1"; strong?:"1"; lighter?:"1"; plowing?:"1"; heavy?:"1"; crop?:PlotContext["planting"] };
export type Answers = Record<Input, string> & { plot: Plot; soil: Soil } & Work;
export function workInputs(c:PlotContext):Work {
  const w:Work={};
  if(c.area) w.land=String(c.area.sqm);
  if(c.scope==="part") {
    w.partial="1";
    if(c.workArea) w.portion=String(c.workArea.sqm);
  }
  if(c.idleYears) w.years=String(c.idleYears);
  if(c.plow) w.plowing="1";
  if(c.heavySoil) w.hard="1";
  if(c.demand==="strong") w.strong="1";
  if(c.demand==="heavy" && !c.heavySoil) w.heavy="1";
  if(c.light) w.lighter="1";
  if(c.planting) w.crop=c.planting;
  return w;
}
function readWork(p:SearchParams) {
  const w:Work={};
  for(const k of ["hard","strong","lighter","partial","heavy","plowing"] as const) if(p[k]==="1") w[k]="1";
  for(const k of ["land","portion","years"] as const) {
    const n=p[k];
    if(typeof n==="string" && /^\d{1,13}(?:\.\d{1,4})?$/.test(n) && Number(n)>0 && Number(n)<=1e12 &&
      (k!=="years" || /^[1-9]\d?$/.test(n)) && (k!=="portion" || w.partial)) w[k]=n;
  }
  if(typeof p.crop==="string" && Object.hasOwn(plantingNames,p.crop)) w.crop=p.crop as Work["crop"];
  return w;
}
export function workSummary(a:Answers) {
  const area=(n:string)=>Number(n)>=10000 ? Number(n)/10000+" ჰა" : Number(n)+" მ²";
  return [a.crop && plantingNames[a.crop],a.land && area(a.land),a.partial && (a.portion?"სამუშაო ფართობი "+area(a.portion):"ნაკვეთის ნაწილი"),
    a.years && a.years+" წელი დაუმუშავებელი", a.hard && "მძიმე მიწა", a.plowing && "ხვნა", a.strong && "მეტი სიმძლავრე",
    a.heavy && "მეტი წონა", a.lighter && "ნაკლები წონა"].filter(Boolean).join(" · ");
}
export const initialPlot: Answers = {
  plot: "rows", soil: "unknown", width: "", depth: "", budget: "", minBudget:"", spacing: "", margin: "", span: "",
};
type Measurements = Record<Measure, number | null>;
export type ModelFacts = Measurements & { id: string; weight: number | null; horsepower?:number|null; mini?:boolean; checkWidth?:boolean };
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
    ...readWork(params), plot: params.plot, soil: params.soil === "worked" || params.soil === "first" ? params.soil : "unknown",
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
    const checkWidth=width===140 && /^170GS(?:-L|-D32)?$/i.test(p.model??"") && /AMUR/i.test(p.name);
    return { id:p.id, checkWidth, width:disputed ? null : width, depth:maximum(p,"working_depth_cm"),
      weight:maximum(p,"weight_kg",["კგ","kg"]),horsepower:maximum(p,"power_hp",["ცხ.ძ.","ცხ.ძ","hp"]),mini:p.attributes.class==="მინი" || /მინი|mini/i.test(p.name),
      budget:price!==null && Number.isFinite(price) && price>0 ? price : null };
  });
}

// Provisional store policy. These are ranking choices, not machine ratings.
export const largeArea=10000;
export function deriveNeeds(a:Answers) {
  const area=Number(a.partial ? a.portion : a.land)||0;
  const broad=a.plot==="open" && area>=largeArea;
  const tillage=!!a.plowing || (a.plot==="open" && (a.soil==="first" || (Number(a.years)>=2 && a.soil!=="worked")));
  const heavy=!!(a.hard || a.heavy);
  const strong=!!a.strong;
  const light=!!a.lighter;
  return {area,broad,tillage,heavy,strong,light,excludeMini:broad || tillage || heavy || strong};
}
// Use the middle of the full-size catalog as a comparison, never a claim
// of suitability. Measure once before budget/size filters, so a low cap
// cannot turn a light machine into a powerful one. No per-SKU bonuses.
function middle(values:number[]) {
  const ordered=values.sort((a,b)=>a-b);
  return ordered[Math.floor((ordered.length-1)/2)] ?? 0;
}
function workloadOrder(models:ModelFacts[],need:ReturnType<typeof deriveNeeds>) {
  if(!need.excludeMini || need.light) return null;
  const full=models.filter(m=>!m.mini && m.width && m.weight && m.horsepower);
  const weight=middle(full.map(m=>m.weight!));
  const power=middle(full.filter(m=>m.weight!>=weight).map(m=>m.horsepower!));
  return (m:ModelFacts)=>{
    const hasWeight=!!m.weight && m.weight>=weight;
    const hasPower=!!m.horsepower && (need.strong ? m.horsepower>power : m.horsepower>=power);
    if(hasWeight && hasPower) return 0;
    if(need.strong && hasWeight && m.horsepower===power) return 1;
    if(need.strong ? hasPower : hasWeight) return 2;
    if(m.horsepower && m.horsepower>=power) return 3;
    return 4;
  };
}

export function selectPlot(models: ModelFacts[], answers: Answers) {
  const values = limits(answers);
  if (!values) return null;
  const {width, depth, budget, minBudget, span} = values;
  const rows = answers.plot==="rows";
  const need=deriveNeeds(answers);
  const matches = models.filter(m=>
    m.width!==null && (width===null || (rows ? m.width<=width : m.width>=width)) &&
    (span===null || m.width<=Math.round(span*100)) &&
    (depth===null || (m.depth!==null && m.depth>=depth)) &&
    (budget===null || (m.budget!==null && m.budget<=budget)) &&
    (minBudget===null || (m.budget!==null && m.budget>=minBudget)) &&
    (!need.excludeMini || !m.mini) &&
    (!need.strong || !!m.horsepower) && (!(need.heavy || need.light) || !!m.weight)
  );
  const order=workloadOrder(models,need);
  const tie=(a:ModelFacts,b:ModelFacts)=>{
    if(need.light) return byWeight(a,b);
    if(!order) return 0;
    const group=order(a);
    return group-order(b) || (group>0 && need.strong ? (b.horsepower??0)-(a.horsepower??0) : 0) ||
      (group>0 && (need.heavy || need.tillage) ? byWeight(b,a) : 0);
  };
  if (span!==null && !answers.plowing) {
    return matches.sort((a,b)=>passes(span,a.width!)-passes(span,b.width!) || tie(a,b) || byPrice(a,b));
  }
  // With a limit, present the closest published spans first. Without one, show
  // narrower implements between rows and wider ones for an open plot.
  const direction = (rows === (width===null)) ? 1 : -1;
  const small=(need.area>0 || answers.partial || (!budget && !minBudget && !depth)) && !need.excludeMini && !rows && !width;
  matches.sort((a,b)=> (rows && width!==null ? b.width!-a.width! : 0) || tie(a,b) ||
    (small || (order && !need.broad && !width) ? byPrice(a,b) : 0) || direction*(a.width!-b.width!) || byPrice(a,b));
  return matches;
}

/** Ideal parallel strips, no overlap, no assumptions about speed or turning. */
export function passes(span: number, width: number) {
  return Math.ceil(Math.round(span * 100) / width);
}

export function priceDifference(model:ModelFacts,base:ModelFacts) {
  if(model.id===base.id || model.budget===null || base.budget===null) return;
  const diff=fromTetri(toTetri(model.budget)-toTetri(base.budget));
  return diff ? formatPrice(Math.abs(diff))+(diff>0 ? "-ით მეტი" : "-ით იაფი") : "იგივე ფასი";
}

export type Reason = "work" | "depth" | "lighter" | "higher" | "lower" | "price" | "width" | "passes" | "weight" | "power" | "fit";
export const headings: Record<Reason,string> = {
  work:"წონა და სიმძლავრე", higher:"მძლავრი მოდელი", lower:"უფრო დაბალი ფასი", depth:"მეტი სიღრმე", lighter:"ნაკლები წონა",
  price:"ყველაზე დაბალი ფასი", width:"ყველაზე ფართო კვალი", passes:"ყველაზე ცოტა გავლა",
  weight:"ყველაზე მსუბუქი", power:"უფრო ძლიერი", fit:"შესადარებლად",
};
export type Highlight = { model: ModelFacts; reasons: Reason[] };
const byPrice = (a: ModelFacts,b: ModelFacts) => (a.budget??Infinity)-(b.budget??Infinity);
const byWeight = (a: ModelFacts,b: ModelFacts) => (a.weight??Infinity)-(b.weight??Infinity);

/** Rank once, then show only alternatives with an identifiable trade-off. */
export function highlights(matches:ModelFacts[], values:Limits, plot:Plot, input?:Answers, catalog=matches) {
  const first=values.span && !input ? [...matches].sort((a,b)=>passes(values.span!,a.width!)-passes(values.span!,b.width!)||byPrice(a,b))[0] : matches[0];
  if(!first) return [];
  const need=deriveNeeds(input ?? {...initialPlot,plot});
  const picks:Highlight[]=[];
  const add=(m:ModelFacts|undefined,reason:Reason)=>{
    if(!m || picks.length>=3 || picks.some(p=>p.model.id===m.id)) return;
    picks.push({model:m,reasons:[reason]});
  };
  const order=workloadOrder(catalog,need);
  if(order) {
    // Shortlist comparable machines only. All hard matches remain accessible.
    const group=order(first);
    const peers=matches.filter(m=>order(m)===group && m.budget!==null && (!group ||
      ((!need.strong || m.horsepower===first.horsepower) && (!(need.heavy || need.tillage) || m.weight===first.weight))));
    const reason=group!==0 ? "fit" : values.span && !input?.plowing ? "passes" :
      plot==="rows" && values.width ? "width" : need.strong ? "higher" : "work";
    add(first,reason);
    const cheaper=peers.filter(m=>byPrice(m,first)<0).sort(byPrice)[0];
    if(cheaper) add(cheaper,"lower");
    const stronger=peers.filter(m=>m.horsepower && first.horsepower && m.horsepower>first.horsepower).sort(byPrice)[0];
    add(stronger,"power");
    if(picks.length<2) {
      const deeper=peers.find(m=>first.depth && m.depth && m.depth>first.depth);
      if(deeper) add(deeper,"depth");
      else add(peers.find(m=>m.id!==first.id),"fit");
    }
    return picks;
  }
  const cheapest=matches.filter(m=>m.budget!==null).sort(byPrice)[0];
  const widest=[...matches].sort((a,b)=>b.width!-a.width! || byPrice(a,b))[0];
  const cheap=cheapest && cheapest.budget! < (first.budget??Infinity);
  const rows=plot==="rows";
  const reason:Reason=rows && values.width ? "width" : values.span && !input?.plowing ? "passes" :
    need.light ? "weight" :
    first===widest && !rows ? "width" : first===cheapest ? "price" : "fit";
  add(first,reason);
  if(!cheap && first===cheapest && first.budget!==null && reason!=="price") picks[0].reasons.unshift("price");
  if(first.weight!=null && !need.heavy && matches.every(x=>x.weight==null || first.weight!<=x.weight) && reason!=="weight") picks[0].reasons.push("weight");
  if(cheap) add(cheapest,"price");
  if(rows) {
    const lightest=matches.filter(m=>m.weight!==null).sort((a,b)=>byWeight(a,b)||byPrice(a,b))[0];
    if(lightest && lightest.weight! < (first.weight??Infinity)) add(lightest,"weight");
    const alternative=matches.find(m=>m.width!==first.width && m.id!==cheapest?.id && m.budget!==null && m.budget!<(first.budget??0));
    if(alternative) add(alternative,"fit");
  } else if(!need.light && !need.heavy && !need.strong) {
    if(widest.width!>first.width! && !values.span) add(widest,"width");
    else {
      const stronger=matches.filter(m=>first.horsepower && (m.horsepower??0)>first.horsepower
        && m.budget!==null && (!values.span || passes(values.span,m.width!)===passes(values.span,first.width!)))
        .sort((a,b)=>(values.budget ? (b.horsepower??0)-(a.horsepower??0):0) || byPrice(a,b))[0];
      add(stronger,"power");
    }
  }
  if(picks.length===1 && values.minBudget && values.budget) {
    const alternative=matches.find(m=>m.id!==first.id && m.depth && first.depth && m.depth>first.depth) ??
      matches.find(m=>m.id!==first.id && m.weight && first.weight && m.weight<first.weight) ??
      matches.find(m=>m.id!==first.id);
    if(alternative) add(alternative,alternative.depth && first.depth && alternative.depth>first.depth ? "depth" :
      alternative.weight && first.weight && alternative.weight<first.weight ? "lighter" : "fit");
  }
  return picks;
}

export function recommend(models:ModelFacts[], a:Answers) {
  const values=limits(a);
  if(!values) return null;
  const matches=selectPlot(models,a)!;
  return {matches,picks:highlights(matches,values,a.plot,a,models),changes:matches.length ? [] : adjustments(models,a)};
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
