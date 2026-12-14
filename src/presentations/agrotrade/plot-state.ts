import type { PlotStep } from "./plot-offers";
import { plantingNames } from "./plot-context";
import { checkCentimetres, initialPlot, workInputs, validatePlot, type Answers } from "./soil";
import { understandPlot } from "./plot-dictation";

export const plotPath="/choose/plot";
const prefix="#selection?";
const phrases={
  goal:["prepare","rows","travel","mow","unsure"], demand:["strong","heavy"], scope:["whole","part"],
  planting:Object.keys(plantingNames), cut:["edges","lawn","field"], cover:["grass","brush","clear","unknown"],
  density:["sparse","mixed","dense","unknown"], task:["water","spray","power","tractor","tractorService"], soil:["worked","first","unknown"],
};
const numeric=["spacing","width","margin","depth","budget","minBudget","span"] as const;
const decimal=/^\d{1,8}(?:\.\d{1,2})?$/;
type Choice=keyof typeof phrases;

// Never serialize a transcript, free text, contact details, or a catalog price.
export function plotLink(c:PlotStep) {
  const p=new URLSearchParams();
  for(const key of Object.keys(phrases) as Choice[]) if(c[key]) p.set(key,c[key]);
  for(const key of numeric) if(c[key] && decimal.test(c[key])) p.set(key,c[key]);
  for (const key of ["noGrass","noTiller","heavySoil","light","plow"] as const) if(c[key]) p.set(key,"1");
  if(c.idleYears) p.set("idle",String(c.idleYears));
  for(const key of ["area","workArea"] as const) {
    const area=c[key];
    if(!area) continue;
    p.set(key,String(area.sqm));
    if(area.label.includes("სოტკა")) p.set(key+"Unit","sotka");
    if(area.label.startsWith("დაახლოებით")) p.set(key+"About","1");
  }
  if(c.uncertainArea) p.set("digits",c.uncertainArea.heard.replace(/\D/g,""));
  return plotPath+prefix+(p.toString() || "goal=unsure");
}

export function readSelection(hash:string):PlotStep|null {
  if(!hash.startsWith(prefix) || hash.length>900) return null;
  const p=new URLSearchParams(hash.slice(prefix.length));
  const c:PlotStep={};
  for(const key of Object.keys(phrases) as Choice[]) {
    const v=p.get(key);
    if(v && (phrases[key] as string[]).includes(v)) Object.assign(c,{[key]:v});
  }
  for(const key of numeric) {
    const v=p.get(key);
    if(v && decimal.test(v)) c[key]=v;
  }
  for (const key of ["noGrass","noTiller","heavySoil","light","plow"] as const) if(p.get(key)==="1") c[key]=true;
  if(/^[1-9]\d?$/.test(p.get("idle")??"")) c.idleYears=Number(p.get("idle"));
  for(const key of ["area","workArea"] as const) {
    const sqm=Number(p.get(key));
    if(!Number.isFinite(sqm) || sqm<=0 || sqm>1e12) continue;
    const label=p.get(key+"Unit")==="sotka" ? sqm/100+" სოტკა" : sqm>=10000 ? sqm/10000+" ჰა" : sqm+" მ²";
    c[key]={sqm,label:(p.get(key+"About")==="1"?"დაახლოებით ":"")+label};
  }
  const digits=p.get("digits");
  if(!c.area && digits && /^\d\d$/.test(digits)) c.uncertainArea=understandPlot(digits[0]+" "+digits[1]+" ჰა").context.uncertainArea;
  return Object.keys(c).length ? c : null;
}

export function measurements(c:PlotStep):Answers {
  const data={...initialPlot,...workInputs(c),plot:c.goal==="rows" ? "rows" as const : "open" as const,soil:c.soil??"unknown"};
  for(const key of numeric) data[key]=c[key]??"";
  return data;
}

export function pendingMeasure(c:PlotStep) {
  if(c.goal!=="rows" || c.width) return null;
  return !c.spacing ? "spacing" : !c.margin ? "margin" : null;
}

export function measureError(c:PlotStep) {
  const input=measurements(c);
  if(pendingMeasure(c)) {
    // Validate the known measurement without assigning an unspoken margin.
    const key=c.spacing ? "spacing" : "margin";
    if(input[key]) {
      const error=checkCentimetres(Number(input[key]),key);
      if(error) return error;
    }
    input.spacing=input.margin="";
  }
  return validatePlot(input).error;
}

export function describePlot(raw:string) {
  const {context,fields,note,guided}=understandPlot(raw);
  const step:PlotStep={...context};
  for(const key of numeric) if(fields[key]) step[key]=fields[key];
  if(fields.soil) step.soil=fields.soil;
  if(!step.goal && !step.task && !step.cover) step.goal="unsure";
  const error=!guided ? note : measureError(step);
  return {step,error};
}
