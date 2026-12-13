import { formatSpec } from "@/lib/catalog/product-presentation";
import { mainImage } from "@/lib/catalog/product-media";
import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/catalog/types";
import type { PlotContext } from "./plot-context";

export const directions = {
  brush: ["ბენზინის ცელი", "ხეებს შორის, ღობესთან და უსწორმასწორო ადგილებში."],
  lawn: ["გაზონის საკრეჭი", "სწორ ზედაპირზე ბალახის თანაბრად შესაკრეჭად."],
  soil: ["მოტობლოკი", "მიწის გასაფხვიერებლად და დასათესად მოსამზადებლად."],
  ride: ["კვადროციკლი", "დიდ ნაკვეთზე ერთი ადგილიდან მეორემდე გადასაადგილებლად."],
  field: ["სათიბი მოტობლოკი", "ღია მინდორში ფართო ზოლებად სათიბად."],
} as const;
type Kind=keyof typeof directions;
export type Example={kind:Kind; name:string; href:string; photo?:string; price:Product["price"]; width?:number; fact?:string; family?:string};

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
  for (const p of products) {
    if (!p.visible || p.availability.status==="out_of_stock") continue;
    const kind=classify(p);
    if (!kind) continue;
    const photo=mainImage(p)?.file;
    const keys=kind==="ride" ? ["max_load_kg","displacement_cc"] : kind==="soil" ? ["working_width_cm","weight_kg"] :
      kind==="brush" ? ["weight_kg","displacement_cc"] : ["cutting_width","weight_kg"];
    const fact=keys.map(key=>p.specs.find(s=>s.key===key && s.value.trim() &&
      (key!=="working_width_cm" || widths.get(p.id)!=null))).find(Boolean);
    examples.push({kind,family:p.variant_group??undefined,fact:fact ? fact.label+" · "+formatSpec(fact) : undefined,name:p.name,href:"/p/"+p.slug,price:p.price,
      width:kind==="soil" ? widths.get(p.id)??undefined : undefined,
      photo:photo && media.has(photo) ? "/media/"+photo : undefined});
  }
  return examples.sort((a,b)=>cost(a)-cost(b));
}
const cost=(x:Example)=>x.price.promo??x.price.base??Infinity;

// Compare two different trade-offs instead of showing three near-identical
// variants. A hectare is a display preference, not a machine capacity limit.
function compareSoil(c:PlotContext, matches:Example[]) {
  const measured=matches.filter(x=>x.width && Number.isFinite(cost(x)));
  if (!measured.length) return matches.slice(0,1);
  const byWidth=measured.sort((a,b)=>b.width!-a.width! || cost(a)-cost(b));
  const wide=byWidth[0];
  const less=byWidth.filter(x=>cost(x)<cost(wide));
  if (!less.length) return [wide];
  const area=c.scope==="part" ? c.workArea : c.area;
  const broad=area ? area.sqm>=10000 : c.uncertainArea?.choices.every(a=>a.sqm>=10000) ?? c.scope==="whole";
  if (broad) return [wide,less[0]];
  const cheapest=less.reduce((best,x)=>cost(x)<cost(best) ? x : best);
  return [cheapest,wide];
}

export function soilComparison(c:PlotContext,items:Example[]) {
  if (c.goal!=="prepare") return;
  const models=items.filter(i=>i.kind==="soil" && i.width);
  if (!models.length) return;
  const area=c.scope==="part" ? c.workArea : c.area;
  const wide=models.reduce((best,x)=>x.width!>best.width! ? x : best);
  const details=new Map<string,{reason:string; distance?:string}>();
  for (const model of models) {
    const saving=cost(wide)-cost(model);
    const reason=models.length===1 ? "მიწის გასაფხვიერებლად" : model===wide ? "ნაკლები გავლა" :
      saving>0 && Number.isFinite(saving) ? formatPrice(saving)+"-ით იაფი" : "ვიწრო სამუშაო ზოლი";
    // One theoretical coverage at the upper end of the published working span.
    const metres=area ? area.sqm*100/model.width! : undefined;
    const distance=metres && metres>=1000 ? String(Math.round(metres/100)/10).replace(".",",")+" კმ" :
      metres ? Math.round(metres)+" მ" : undefined;
    details.set(model.href,{reason,distance});
  }
  return {details,area};
}

export function paths(c:PlotContext):Kind[] {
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
  if (c.cover==="clear") return ["soil","ride"];
  return ["brush","lawn","soil","ride"];
}

export function offers(c:PlotContext, examples:Example[], budget?:string, strip?:number|null) {
  const kinds=paths(c);
  return kinds.flatMap(kind=>{
    const matches=examples.filter(item=>item.kind===kind &&
      (!budget || cost(item)<=Number(budget)) &&
      (!strip || (item.width!==undefined && item.width<=strip)));
    const distinct=matches.filter((item,i)=>!item.family || matches.findIndex(x=>x.family===item.family)===i);
    if (kind==="soil" && c.goal!=="rows" && !strip) {
      return compareSoil(c,distinct).slice(0,kinds.length===1 ? 2 : 1);
    }
    return distinct.slice(0,kinds.length===1 ? 3 : 1);
  });
}
