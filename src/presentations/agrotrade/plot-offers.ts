import { formatSpec } from "@/lib/catalog/product-presentation";
import { mainImage } from "@/lib/catalog/product-media";
import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/catalog/types";
import type { PlotContext } from "./plot-context";
import { initialPlot, plotFacts, recommend, workInputs, type ModelFacts, type Reason, type Answers } from "./soil";

export const directions = {
  brush: ["ბენზინის ცელი", "ხეებს შორის, ღობესთან და უსწორმასწორო ადგილებში."],
  lawn: ["გაზონის საკრეჭი", "სწორ ზედაპირზე ბალახის თანაბრად შესაკრეჭად."],
  soil: ["მოტობლოკი", "მიწის გასაფხვიერებლად და დასათესად მოსამზადებლად."],
  ride: ["კვადროციკლი", "დიდ ნაკვეთზე ერთი ადგილიდან მეორემდე გადასაადგილებლად."],
  field: ["სათიბი მოტობლოკი", "ღია მინდორში ფართო ზოლებად სათიბად."],
} as const;
type Kind=keyof typeof directions;
export type Example={reason?:Reason;model?:ModelFacts;kind:Kind; name:string; href:string; photo?:string; price:Product["price"]; width?:number; fact?:string; family?:string};

// This store uses LAWN_MOWER for several very different machines. Require
// evidence for each example, and keep children's vehicles out of farm work.
function classify(p:Product):Kind|undefined {
  if (p.product_type==="ATV" && p.attributes.audience==="მოზრდილი" && !/საბავშვო|ბავშვ|kids|junior|child/i.test(p.name+" "+(p.subtitle??""))) return "ride";
  if (p.product_type==="MOTOBLOCK" && !/სათიბ/.test(p.name)) return "soil";
  if (p.product_type==="BRUSHCUTTER" && !/ელექტრ|აკუმულატორ/.test(p.name) &&
    p.specs.some(s=>["fuel_tank_l","displacement_cc"].includes(s.key) || /ბენზინ/.test(s.value))) return "brush";
  if (p.product_type==="LAWN_MOWER") {
    if (/მოტობლოკ/.test(p.name)) return "field";
    if (/გაზონ/.test(p.name) && p.specs.some(s=>s.key==="cutting_height")) return "lawn";
  }
}

export function plotExamples(products:Product[], media:Set<string>, widths:Map<string,number|null>):Example[] {
  const examples:Example[]=[];
  const facts=new Map(plotFacts(products).map(m=>[m.id,m]));
  for (const p of products) {
    if (!p.visible || p.availability.status==="out_of_stock") continue;
    const kind=classify(p);
    if (!kind) continue;
    const photo=mainImage(p)?.file;
    const keys=kind==="ride" ? ["max_load_kg","displacement_cc"] : kind==="soil" ? ["working_width_cm","weight_kg"] :
      kind==="brush" ? ["weight_kg","displacement_cc"] : ["cutting_width","weight_kg"];
    const fact=keys.map(key=>p.specs.find(s=>s.key===key && s.value.trim() &&
      (key!=="working_width_cm" || widths.get(p.id)!=null))).find(Boolean);
    examples.push({kind,model:facts.get(p.id),family:p.variant_group??undefined,fact:fact ? fact.label+" · "+formatSpec(fact) : undefined,name:p.name,href:"/p/"+p.slug,price:p.price,
      width:kind==="soil" ? widths.get(p.id)??undefined : undefined,
      photo:photo && media.has(photo) ? "/media/"+photo : undefined});
  }
  return examples.sort((a,b)=>cost(a)-cost(b));
}
const cost=(x:Example)=>x.price.promo??x.price.base??Infinity;

export type PlotStep=PlotContext & Partial<Omit<Answers,"plot">>;

export function soilRecommendation(c:PlotStep,examples:Example[],strip?:number|null) {
  const input:Answers={...initialPlot,...workInputs(c),plot:c.goal==="rows" || strip ? "rows" : "open",
    width:strip ? String(strip) : c.width??"",soil:c.soil??"unknown",depth:c.depth??"",span:c.span??"",
    minBudget:c.minBudget??"",budget:c.budget??""};
  const byId=new Map(examples.filter(x=>x.model).map(x=>[x.model!.id,x]));
  const result=recommend([...byId.values()].map(x=>x.model!),input);
  return {
    picks:result?.picks.map(p=>({...byId.get(p.model.id)!,reason:p.reasons[0]}))??[],
    matches:result?.matches.map(m=>byId.get(m.id)!)??[],
    changes:result?.changes??[],
  };
}

export function soilComparison(c:PlotContext,items:Example[]) {
  if (c.goal!=="prepare") return;
  const models=items.filter(i=>i.kind==="soil" && i.width);
  if (!models.length) return;
  const area=c.scope==="part" ? c.workArea : c.area;
  const widest=Math.max(...models.map(x=>x.width!));
  const maxPrice=Math.max(...models.map(cost));
  const bestPower=Math.max(...models.map(x=>x.model?.horsepower??0));
  const bestWeight=Math.max(...models.map(x=>x.model?.weight??0));
  const details=new Map<string,{reason:string; distance?:string}>();
  for (const model of models) {
    const saving=maxPrice-cost(model);

    const reason=c.light && model===models[0] ? "ყველაზე მსუბუქი" : models.length===1 ? "მიწის გასაფხვიერებლად" :
      (c.demand==="heavy" || c.heavySoil) && !c.light && c.demand!=="strong" && model.model?.weight===bestWeight ? "მეტი წონა" :
      c.demand==="strong" && model.model?.horsepower===bestPower ? "მეტი სიმძლავრე" :
      saving>0 && Number.isFinite(saving) ? formatPrice(saving)+"-ით იაფი" :
      model.width===widest && models.some(m=>m.width!<widest) ? "ნაკლები გავლა" :
      model.model?.horsepower===bestPower && models.some(m=>(m.model?.horsepower??0)<bestPower) ? "მეტი სიმძლავრე" : "შესადარებლად";
    // One theoretical coverage at the upper end of the published working span.
    const metres=area ? area.sqm*100/model.width! : undefined;
    const distance=metres && metres>=1000 ? String(Math.round(metres/100)/10).replace(".",",")+" კმ" :
      metres ? Math.round(metres)+" მ" : undefined;
    details.set(model.href,{reason,distance});
  }
  return {details,area};
}

export function paths(c:PlotContext):Kind[] {
  return categories(c).filter(k=>!(c.noGrass && ["brush","field","lawn"].includes(k)) && !(c.noTiller && ["field","soil"].includes(k)));
}
function categories(c:PlotContext):Kind[] {
  if (c.task) return [];
  if (c.goal==="travel") return ["ride"];
  if (c.goal==="rows") return ["soil"];
  if (c.goal==="prepare") return c.cover==="grass" ? ["soil",c.scope==="whole" ? "field" : "brush"] : ["soil"];
  if (c.cover==="brush") return [];
  if (c.goal==="mow" || c.cover==="grass") {
    if (c.cut==="edges") return ["brush"];
    if (c.cut==="lawn") return ["lawn"];
    if (c.cut==="field" || c.scope==="whole") return ["field"];
    return ["brush","lawn"];
  }
  if (c.noGrass || c.cover==="clear") return ["soil","ride"];
  return ["brush","lawn","soil","ride"];
}

export function offers(c:PlotStep, examples:Example[], budget=c.budget, strip?:number|null, all=false) {
  const kinds=paths(c);
  return kinds.flatMap(kind=>{
    if (kind==="soil") {
      const result=soilRecommendation({...c,budget},examples,strip);
      return all ? result.matches : kinds.length===1 ? result.picks : result.picks.slice(0,1);
    }
    const matches=examples.filter(item=>item.kind===kind && (!budget || cost(item)<=Number(budget)) &&
      (!c.minBudget || (Number.isFinite(cost(item)) && cost(item)>=Number(c.minBudget))));
    const distinct=matches.filter((item,i)=>!item.family || matches.findIndex(x=>x.family===item.family)===i);
    return all ? distinct : distinct.slice(0,kinds.length===1 ? 3 : 1);
  });
}

export function minimumPrice(c:PlotStep,examples:Example[],strip?:number|null) {
  const matches=offers({...c,budget:undefined,minBudget:undefined},examples,undefined,strip,true);
  const min=Math.min(...matches.map(cost));
  return Number.isFinite(min) ? min : null;
}
