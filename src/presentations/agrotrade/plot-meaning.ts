import { plantingNames, type PlotContext } from "./plot-context";
import { normalize, understandPlot, rowDistance } from "./plot-dictation";
import type { PlotStep } from "./plot-offers";

// The model can classify a turn and quote spans. It cannot choose a product,
// set a price, produce advice or supply a number that the customer did not say.
const choices={
  goal:["prepare","rows","mow","travel"], task:["spray","water","power","tractor","tractorService"],
  planting:Object.keys(plantingNames) as (keyof typeof plantingNames)[], scope:["whole","part"], cut:["field","lawn","edges"],
  cover:["grass","clear","brush"], density:["sparse","dense","mixed"],
  soil:["worked","first"], ground:["heavy","normal"], weight:["light","heavy"],
  power:["strong"], mowing:["exclude","want"], tiller:["exclude","want"],
} as const;
const spans=["area","workArea","budget","minBudget","depth","margin","spacing","width","span","idleYears"] as const;
type Span=typeof spans[number];
type Tag=keyof typeof choices;
type Extraction = {[K in Tag]:typeof choices[K][number]|null} & Record<Span,string|null>;
const tags=Object.keys(choices) as Tag[];
export const plotSchema={
  type:"object",additionalProperties:false,required:[...tags,...spans],
  properties:{
    ...Object.fromEntries(tags.map(k=>[k,{type:["string","null"],enum:[...choices[k],null]}])),
    ...Object.fromEntries(spans.map(k=>[k,{type:["string","null"]}])),
  },
};

export function validMeaning(value:unknown):value is Extraction {
  if(!value || typeof value!=="object" || Array.isArray(value)) return false;
  const fields=value as Record<string,unknown>;
  return Object.keys(fields).length===plotSchema.required.length &&
    tags.every(k=>fields[k]===null || (choices[k] as readonly unknown[]).includes(fields[k])) &&
    spans.every(k=>fields[k]===null || (typeof fields[k]==="string" && fields[k].length>0 && fields[k].length<=60));
}

const prefixes={spacing:"რიგებს შორის ", margin:"თითო მხარეს ", depth:"სიღრმე ",width:"სამუშაო სიგანე ",span:"ნაკვეთის სიგანე "};
function takeValue(step:PlotStep,k:Span,quote:string) {
  if(step[k]!==undefined) return;
  const t=normalize(quote);
  if(k==="area" || k==="workArea") {
    const {context}=understandPlot(t);
    if(context.area && !context.uncertainArea) step[k]=context.area;
  } else if(k==="idleYears") {
    const count=t.match(/^([1-9]\d?)\s*(?:წელ|წლი)/);
    if(count) step.idleYears=Number(count[1]);
  } else if(k==="budget" || k==="minBudget") {
    const cost=t.match(/^(\d{1,7}(?:\.\d{1,2})?)\s*(?:ლარ[ა-ჰ]*|₾|gel)?(?:-?(?:დან|მდე))?$/);
    if(cost && Number(cost[1])>0) step[k]=cost[1];
  } else {
    if(k==="margin" && /^\d+(?:\.\d+)?$/.test(t)) return;
    const v=understandPlot(prefixes[k]+t).fields[k];
    if(v) step[k]=v;
  }
}

export function applyMeaning(text:string, local:PlotStep, result:unknown, previous?:PlotStep):PlotStep {
  if(!validMeaning(result)) return local;
  const step={...local};
  for(const k of spans) {
    const quote=result[k];
    if(!quote || !text.includes(quote) || (step.uncertainArea && (k==="area" || k==="workArea"))) continue;
    // Do not reinterpret a single price or the area of a subsection as a second value.
    if((k==="budget" && local.minBudget && !local.budget) || (k==="minBudget" && local.budget && !local.minBudget)) continue;
    if(k==="area" && local.workArea && !local.area) continue;
    takeValue(step,k,quote);
  }
  if(step.workArea) {
    const total=step.area??previous?.area;
    if(!total || step.workArea.sqm>=total.sqm) delete step.workArea;
    else step.scope="part";
  }
  if(result.task && !step.task) step.task=result.task;
  if(result.goal && (!step.goal || step.goal==="unsure" || result.mowing==="exclude" || result.tiller==="exclude")) step.goal=result.goal;
  if(result.scope && !step.scope) step.scope=result.scope;
  if(result.soil && !step.soil) step.soil=result.soil;
  if(result.cover && !step.cover) step.cover=result.cover;
  if(result.density && !step.density) step.density=result.density;
  if(result.cut && (!step.goal || step.goal==="mow" || step.goal==="unsure")) {
    step.cut=result.cut;step.goal="mow";
  }
  if(result.planting && step.goal!=="rows" && !step.task) {
    step.planting??=result.planting;step.goal="prepare";
  }
  if(result.ground==="heavy") step.heavySoil=true;
  if(result.ground==="normal") {delete step.heavySoil;if(step.demand==="heavy") delete step.demand;}
  if(result.weight==="light") step.light=true;
  if(result.weight==="heavy" && !step.light) step.demand="heavy";
  if(result.power==="strong") step.demand="strong";
  if(step.light && step.demand==="heavy") delete step.demand;
  if(result.mowing==="exclude") step.noGrass=true;
  if(result.tiller==="exclude") step.noTiller=true;
  if(step.noGrass) {
    delete step.cover;delete step.cut;delete step.density;
    if(step.goal==="mow") step.goal="unsure";
  }
  if(step.noTiller && (step.goal==="prepare" || step.goal==="rows")) step.goal="unsure";
  if(!step.task && !step.noTiller && (step.spacing || step.margin)) step.goal="rows";
  if(step.task) {delete step.goal;delete step.planting;delete step.cut;delete step.plow;}
  return step;
}

// Buttons and plain measurements stay local. Negation can be important even
// when the fast parser has already found a product name.
export function needsModel(raw:string,voice:boolean,previous?:PlotContext) {
  const t=raw.trim();
  if(!t) return false;
  if(voice) return true;
  if(/^(?:[\d,. ₾–—-]+|[\d,. ]+\s*(?:სმ|მეტრი|მ|ჰა|სოტკა|ლარი|ლარამდე|ჰექტარი|მ²))$/i.test(t)) return false;
  if(previous?.goal==="rows" && rowDistance(t,"margin")) return false;
  if(/^(?:მთელ ნაკვეთზე|მხოლოდ ნაწილზე|რიგებს შორის|გაზონზე|მოხნულია|მოსახნავია|არ ვიცი|ბალახი|შეწამვლა|კვადრო|მოტობლოკი)$/i.test(t)) return false;
  if(!/[ა-ჰa-zа-я]/iu.test(t)) return false;
  // Negations, corrections, competing goals and missing intent need a second read.
  if(/(?:^|[^ა-ჰ])(?:არ|არა|ვერ|აღარ|არც|ნუ|ან|მაგრამ|ოღონდ|უკვე მაქვს)(?![ა-ჰ])|შევცდი|სინამდვილეში|ნაცვლად|შევცვალ|გარეშე|უფრო სწორად|გადავიფიქრე|გარდა|უარი/.test(t)) return true;
  const {context:c,fields,guided,priceOnlyIntent}=understandPlot(t);
  if(!guided || c.uncertainArea || (c.goal==="prepare" && c.cover==="grass")) return true;
  if(!c.task && (!c.goal || c.goal==="unsure") && !(previous && Object.keys(fields).length)) return true;
  // A partial local hit (e.g. just a budget in a longer request) isn't enough.
  const numbers=normalize(t).match(/\d+(?:\.\d+)?/g)?.length??0;
  const captured=[c.area,c.workArea,c.idleYears,fields.spacing,fields.margin,fields.width,fields.depth,fields.span,fields.minBudget,fields.budget].filter(Boolean).length;
  if(numbers>captured) return true;
  if(priceOnlyIntent) {
    const residual=normalize(t).replace(/ბიუჯეტ[ა-ჰ]*|ლარ[ა-ჰ]*|მდე|დან|gel|ფასი|მაქვს/g,"");
    return /[ა-ჰa-zа-я]/iu.test(residual);
  }
  return false;
}
