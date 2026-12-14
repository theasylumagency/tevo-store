// Keep the description local. Total area and intended work area are separate facts.
type Area = {sqm:number; label:string};
export const plantingNames = {
  vineyard:"ვენახის გაშენება", orchard:"ბაღის გაშენება", potatoes:"კარტოფილის დარგვა", corn:"სიმინდის დათესვა",
};
export type PlotContext = {
  area?: Area;
  workArea?: Area;
  uncertainArea?: {heard:string; choices:Area[]};
  planting?: keyof typeof plantingNames;
  soil?:"worked"|"first"|"unknown";
  idleYears?: number;
  demand?:"heavy"|"strong";
  heavySoil?:boolean;
  light?:boolean;
  noTiller?:boolean;
  plow?:boolean;
  task?:"water"|"spray"|"power"|"tractor"|"tractorService";
  noGrass?:boolean;
  goal?: "prepare" | "mow" | "rows" | "travel" | "unsure";
  cut?: "edges" | "lawn" | "field";
  scope?: "whole" | "part";
  density?: "sparse" | "mixed" | "dense" | "unknown";
  cover?: "grass" | "brush" | "clear" | "unknown";
};
export type Topic = "cut" | "goal" | "scope" | "cover" | "density";

export const options = {
  goal: [["mow","ბალახი"], ["prepare","მიწის დამუშავება"], ["travel","გადაადგილება"]],
  cut: [["edges","ხეებთან და ღობესთან"],["lawn","გაზონზე"],["field","ღია მინდორში"]],
  scope: [["whole","მთელ ნაკვეთზე"],["part","მხოლოდ ნაწილზე"],["rows","რიგებს შორის"]],
  cover: [["grass","ძირითადად ბალახია"], ["brush","ბუჩქები ან ამონაყარია"],
    ["clear","მიწა თითქმის სუფთაა"], ["unknown","ჯერ არ მინახავს"]],
  density: [["sparse","მეჩხერია, მიწა კარგად ჩანს"], ["mixed","ადგილ-ადგილ ხშირია"],
    ["dense","ხშირია, მიწა თითქმის არ ჩანს"], ["unknown","ზუსტად არ ვიცი"]],
} as const;

const unsure = /არ ვიცი|ვერ (?:ვხვდები|გადავწყვიტე)|არ მინახავს/;
const rejectsGrass=/(?:ბალახ[ა-ჰ]*(?:\s+(?:მო|გა)?თიბვა)?|თიბვა|მოთიბვა|სათიბი|ცელი)\s+არ\s+(?:მაინტერეს|მინდა|მჭირდება|მაწუხ|ვაპირებ)|არ (?:მაინტერესებს|მინდა|მჭირდება|მაწუხებს)\s+(?:ბალახ|თიბვა|სათიბ|ცელი)/;
const equipment=/მოტო\s*(?:ბლოკ|ბოლკ)|კულტივატორ|ფრეზ[ია]|motoblok|мотоблок|გადავბარ|გადაბარ|ბოსტა[ნ]|ბოსტნ|დავამუშაო|დამუშავება|მოვბარ/;
function otherTask(t:string):PlotContext["task"] {
  if (/შეწამვლ|შევწამლ|შესხურ|შემასხურ|შევასხურ/.test(t)) return "spray";
  if (/ამოტუმბ|გადატუმბ|ამოვტუმბ|გადავტუმბ|ტუმბო|ნასოს|მორწყვ|მოვრწყ/.test(t)) return "water";
  if (/ელექტროენერგ|გენერატორ|დენი |ენერგია/.test(t)) return "power";
  if (/ტრაქტორ/.test(t) && !/მოტო\s*ბლოკ|კულტივატორ/.test(t)) {
    return /დაქირავ|ვიქირავ|ვიქირაო|ქირით|ქირაობ|მომსახურ|ტრაქტორით/.test(t) ? "tractorService" : "tractor";
  }
}

function planting(t:string):PlotContext["planting"] {
  if (!/დათეს|დავთეს|დავრგ|დარგვ|გაშენებ|გავაშენ|დასათეს|დასარგავ|ჩავყარ|ჩაყრა/.test(t)) return;
  if (/ვენახ|(?:^|[^ა-ჰ])ვაზ(?:ი|ს|ებ|ის|ი?სთვის)/.test(t)) return "vineyard";
  if (/კარტოფილ/.test(t)) return "potatoes";
  if (/სიმინდ/.test(t)) return "corn";
  if (/ხეხილ|(?:^|[^ა-ჰ])ბაღ/.test(t)) return "orchard";
}

// A number like "1 5 ჰექტარი" in a transcript cannot safely be treated as 5 or 15.
// Keep it out of area calculations until the customer chooses or restates a value.
function possibleAreas(a:string,b:string) {
  const values=new Set([Number(b),Number(a+"."+b),Number(a+b)]);
  return {
    heard:a+" "+b+" ჰა",
    choices:[...values].filter(n=>n>0).map(n=>({sqm:Math.round(n*10000),label:String(n).replace(".",",")+" ჰა"})),
  };
}
// The main plant on a plot and how densely it grows are separate observations.
function grassDensity(t:string):PlotContext["density"] {
  if (/ადგილ[- ]ადგილ|ზოგან|ალაგ[- ]ალაგ/.test(t) && /ხშირ|მეჩხერ|სქელ/.test(t)) return "mixed";
  if (/არ (?:არის |ჩანს )?(?:ძალიან )?(?:ხშირ|მეჩხერ|სქელ)|(?:ხშირი|მეჩხერი|სქელი) (?:არ|არაა)|რამდენად ხშირ|რამდენად სქელ/.test(t)) return;
  const dense=/ხშირი(?:ა|ც)?(?:$|[^ა-ჰ])|ხშირად ამოსულ|სქელი|გაუვალი|გახშირებუ|მიწა (?:თითქმის |საერთოდ )?(?:აღარ|არ) ჩანს/.test(t);
  const sparse=/მეჩხერ|თხელი ბალახ|ბალახი თხელია|მიწა (?:კარგად|აშკარად) ჩანს/.test(t);
  if (dense && sparse) return "mixed";
  if (dense) return "dense";
  if (sparse) return "sparse";
}

export function plotAnswer(topic: Topic, raw:string): Partial<PlotContext> | null {
  const t=raw.toLowerCase().trim().replace(rejectsGrass," ");
  if (topic==="density") {
    if (/^(?:თითქმის |საერთოდ )?(?:აღარ|არ) ჩანს[.!?]*$|^მთლიანად დაფარულია[.!?]*$/.test(t)) return {density:"dense"};
    if (/^(?:ძალიან )?(?:კარგად|აშკარად) ჩანს[.!?]*$/.test(t)) return {density:"sparse"};
    const density=grassDensity(t);
    return density ? {density} : unsure.test(t) || /ვერ ვაფასებ/.test(t) ? {density:"unknown"} : null;
  }
  if (!t || /არ (?:მინდა|მჭირდება|ვაპირებ|არის|მაქვს)|ნუ (?:მირჩევ|შემომთავაზ)/.test(t)) return null;
  if (topic==="cut") {
    if (/მინდორ|სათიბი მოტობლოკ|მთელ|მთლიან|სრულად/.test(t)) return {goal:"mow",cut:"field",...plotAnswer("scope",t)};
    if (/გაზონ|თანაბრად|სწორ ზედაპირ/.test(t)) return {goal:"mow",cut:"lawn"};
    if (/ხეებ|ხეებს|ხეებთან|ღობ|კიდე|უსწორმასწორ|ცელი|ცელით|ტრიმერ/.test(t)) return {goal:"mow",cut:"edges"};
  }
  if (topic==="goal") {
    if (/კვადრო|(?:^|[^a-z])atv(?![a-z])|გადაადგილ|შემოვლა|შემოვიარო|შემოვლას/.test(t)) return {goal:"travel"};
    const rows=/რიგ(?:ებ)?ს? შორის|რიგთაშორის|მწკრივებს შორის/.test(t);
    const sow=equipment.test(t) || planting(t) || /დათეს|დავთეს|დავრგ|დარგვ|გაშენებ|გავაშენ|დასათეს|დასარგავ|მოვხნა|მოხვნა|სახნავ|გაფხვიერ|დავამუშავ|გუთან/.test(t);
    const mow=/მოთიბ|მოვთიბ|გავთიბ|გათიბ|გასათიბ|გაკრეჭ|გავკრიჭ|გავკრეჭ|გაზონ|ცელი|ცელით|სათიბ|ბალახის მოცილებ/.test(t);
    if (/სათიბი მოტობლოკ/.test(t)) return {goal:"mow",cut:"field"};
    if (mow && sow) return {goal:"prepare",cover:"grass",...plotAnswer("scope",t)};
    if (/არ ვიცი (?:ჯერ )?რა (?:გავაკეთო|დავთესო|დავრგო)/.test(t)) return {goal:"unsure"};
    if (mow) {
      const cut=plotAnswer("cut",t);
      if (cut?.cut) return cut;
      const scope=plotAnswer("scope",t)?.scope;
      return scope ? {goal:"mow",scope} : {goal:"mow"};
    }
    if (rows) return {goal:"rows"};
    if (sow) {
      const scope=plotAnswer("scope",t)?.scope;
      return scope ? {goal:"prepare",scope} : {goal:"prepare"};
    }
    const cover=plotAnswer("cover",t);
    if (cover?.cover && cover.cover!=="unknown") return {goal:"unsure",...cover};
    if (unsure.test(t)) return {goal:"unsure"};
  }
  if (topic==="scope") {
    if (/რიგებს შორის|რიგთაშორის|მწკრივებს შორის/.test(t)) return {goal:"rows"};
    const part=/ნაწილ|ნახევარზე|ნახევარს|ნახევრ|პატარა მონაკვეთ/.test(t);
    if (part) return {scope:"part"};
    if (/მთელ|მთლიან|სრულად|ყველა ჰექტარ|სულ ერთიანად/.test(t)) return {scope:"whole"};
  }
  if (topic==="cover") {
    if (/ბუჩქ|ამონაყარ|ეკლებ|ჯაგნარ|ბარდებ/.test(t)) return {cover:"brush"};
    if (/სუფთა|შიშველი მიწა|არაფერი (?:არ )?იზრდება|გაწმენდილ/.test(t)) return {cover:"clear"};
    if (/ბალახ|სარეველ/.test(t)) {
      const density=grassDensity(t);
      return density ? {cover:"grass",density} : {cover:"grass"};
    }
    if (unsure.test(t)) return {cover:"unknown"};
  }
  return null;
}

// Remove just the rejected object. A different clause may still request another job.
const lightTool=/(?:მძიმე\s+(?:მოტო\s*ბლოკ[ა-ჰ]*|ტექნიკა|აპარატი)\s+არ\s+(?:მინდა|მჭირდება|მაწყობს)|არ\s+(?:მინდა|მჭირდება)\s+მძიმე(?:\s+მოტობლოკ[ა-ჰ]*)?|მსუბუქი\s+მოტობლოკ[ა-ჰ]*)/;
const plowWork=/(?:^|[^ა-ჰ])(?:(?:მო|და|გადა)?ხვნ[აი][ა-ჰ]*|(?:მო|და|გადა)?ვხნა[ა-ჰ]*|გუთა?ნ[ა-ჰ]*|მოსახნავ[ა-ჰ]*)(?=$|[^ა-ჰ])/;
const rejectsPlow=/(?:ხვნ[აი][ა-ჰ]*|გუთან[ა-ჰ]*|მოსახნავ[ა-ჰ]*)\s+არ\s+(?:მინდა|მჭირდება|მაინტერესებს|ვაპირებ|არის)|არ\s+(?:მინდა|მჭირდება|მაინტერესებს|ვაპირებ)\s+(?:მიწის\s+)?(?:(?:მო|და)?ხვნ|გუთან|მოვხნა)|გუთნის გარეშე/;
const noTiller=/(?:მოტობლოკ[ა-ჰ]*\s+არ\s+(?:მინდა|მჭირდება|მაინტერესებს)|არ\s+(?:მინდა|მჭირდება|მაინტერესებს)\s+მოტობლოკ[ა-ჰ]*)/;
export function readPlotContext(normalized:string) {
  const context:PlotContext={};
  const areas = new Map<number,NonNullable<PlotContext["area"]>>();
  // Consume area units before reading linear dimensions (including Georgian მ²).
  if (rejectsGrass.test(normalized)) context.noGrass=true;
  if (lightTool.test(normalized)) context.light=true;
  const stripped=normalized.replace(lightTool," ");
  if (noTiller.test(stripped)) context.noTiller=true;
  const text=stripped.replace(noTiller," ").replace(rejectsGrass," ")
    .replace(/(?<![\d.,-])(\d)\s+(\d)\s*(?:ჰექტარ[ა-ჰ]*|ჰა(?:ზე|ს|მდე)?|ha)(?=$|[^ა-ჰa-z0-9])/gu,(_,a,b)=>{
      context.uncertainArea=possibleAreas(a,b);
      return " ფართობი ";
    })
    .replace(/(?<![\d.,-])((?:დაახლოებით|დაახლ\.?|დაახ\.)\s+)?(\d{1,8}(?:[ \u00a0]\d{3})*(?:\.\d{1,4})?)\s*(ჰექტარ[ა-ჰ]*|ჰა(?:ზე|ს|მდე)?|ha|სოტკ[ა-ჰ]*|კვადრატულ[ი]?\s*მეტრ[ა-ჰ]*|კვ\.?\s*მ(?:\.|ეტრ[ა-ჰ]*)?|[მm][²2])(?=$|[^ა-ჰa-z0-9])/gu,
    (_,approx:string,number:string,unit:string)=>{
      const value=Number(number.replace(/\s/g,""));
      const hectares=/^(?:ჰექტარ|ჰა|ha)/.test(unit);
      const sotka=unit.startsWith("სოტკ");
      const sqm=hectares ? Math.round(value*10000) : sotka ? Math.round(value*100) : value;
      if (sqm>0) areas.set(sqm,{sqm,label:(approx?"დაახლოებით ":"")+value+(hectares?" ჰა":sotka?" სოტკა":" მ²")});
      return " ფართობი ";
    });
  if (areas.size===1) {
    context.area=[...areas.values()][0];
    delete context.uncertainArea;
  } else if (areas.size===2 && /მხოლოდ|ნაწილ|აქედან|ჰექტარიდან|ჰა-?დან/.test(normalized)) {
    const [total,part]=[...areas.values()];
    if (part.sqm<total.sqm) {
      context.area=total;
      context.workArea=part;
      context.scope="part";
    }
  }
  const idle=text.match(/(?:^|[^\d.,-])(\d{1,2})\s*(?:წელია|წელიწადია|წლის განმავლობაში|წელი|წელიწადი),?\s*(?:რაც\s+)?(?:მიწა(?:ს)?\s+|ნაკვეთ[ის]?\s+)?(?:(?:არ|ვერ|აღარ)\s+(?:დამიმუშავებია|დამუშავებულა|ვამუშავებ|დამიმუშავია|მომიხნავს|მოხნულა)|დაუმუშავებელ|დაუმუშავებლ|მიტოვებულ)/);
  if (idle && Number(idle[1])>0) context.idleYears=Number(idle[1]);
  const goal=plotAnswer("goal",text);
  const task=otherTask(text);
  if (task && !/არ (მინდა|მჭირდება|მაინტერესებს)/.test(text)) {
    context.task=task;
    return {text,context};
  }
  // Uncertainty about equipment does not mean the farmer has no plans.
  if (goal?.goal!=="unsure") Object.assign(context,goal);
  if (!context.noTiller && plowWork.test(text) && !rejectsPlow.test(text)) {
    context.plow=true;
    context.goal??="prepare";
  }
  if (/თიხნარ|თიხიან|მძიმე (?:მიწ|ნიადაგ)|(?:მიწა|ნიადაგი) მძიმე|გამაგრებული მიწა|ყამირ/.test(text)) context.heavySoil=true;
  if (/ძლიერ|მძლავრ/.test(text)) context.demand="strong";
  else if (context.heavySoil || /მძიმე მოტობლოკ/.test(text)) context.demand="heavy";
  if ((context.demand || context.light) && !context.task && !context.goal && !/ბალახ/.test(text)) context.goal="prepare";
  const plan=planting(text);
  if (context.goal==="prepare" && plan) context.planting=plan;
  if (/ბუჩქ|ამონაყარ|ჯაგნარ|ბალახ|სარეველ|თითქმის სუფთაა/.test(text)) {
    Object.assign(context,plotAnswer("cover",text));
  }
  if (context.cover==="grass" && !context.goal && /ხეებ|ღობ|კიდე|გაზონ|მინდორ|მთელ|მთლიან/.test(text)) Object.assign(context,plotAnswer("cut",text));
  return {text,context};
}

export function nextTopic(c:PlotContext):Topic|null {
  if (c.task) return null;
  if (c.goal==="travel" || c.goal==="rows") return null;
  if (c.goal==="prepare") return c.scope || c.area || c.uncertainArea || c.demand || c.plow || c.soil==="first" ? null : "scope";
  if (c.cover==="brush") return null;
  if (c.goal==="mow" || c.cover==="grass") return c.cut || c.scope==="whole" ? null : "cut";
  return "goal";
}

export function question(topic:Topic) {
  if (topic==="scope") return "სად აპირებ მიწის დამუშავებას?";
  if (topic==="cut") return "სად გინდა ბალახის მოთიბვა?";
  return "რისი გაკეთება გინდა პირველ რიგში?";
}

export function explanation(c:PlotContext) {
  const topic=nextTopic(c);
  if (c.goal==="prepare" && c.soil==="first" && c.planting) return "ჯერ ხვნის ღირებულება გაარკვიე. ამ მოდელებს შემდგომი გაფხვიერებისთვის გაჩვენებთ. ხვნისთვის გუთნის თავსებადობა ცალკე გადაამოწმე.";
  if (c.goal==="prepare" && (c.plow || c.soil==="first")) return "ხვნისთვის ჯერ გუთნის თავსებადობა და მისი ფასი გადაამოწმე. აქ სრული ზომის მოტობლოკებს წონითა და სიმძლავრით ვადარებთ.";
  if (c.goal==="prepare" && c.soil==="worked" && c.planting && !c.heavySoil && !c.demand) return "მიწა უკვე მოხნულია. დარგვამდე გაფხვიერებისთვის ფრეზის სიგანე და მოდელების ფასი შევადარეთ.";
  if (c.goal==="prepare" && c.light) return "მსუბუქი მოდელი გირჩევნია. პირველ რიგში ნაკლებწონიან ვარიანტებს გაჩვენებთ.";
  if (c.goal==="prepare" && c.heavySoil && c.demand==="strong") return "თიხნარი ან მძიმე მიწისთვის სიმძლავრესაც ვადარებთ და წონასაც. გუთნის თავსებადობა ცალკე გადაამოწმე.";
  if (c.goal==="prepare" && c.demand==="strong") return "ძლიერი მოტობლოკი გჭირდება. მსგავსი სიმძლავრის მოდელებიდან ჯერ უფრო ხელმისაწვდომს გაჩვენებთ.";
  if (c.goal==="prepare" && c.demand==="heavy" && !c.heavySoil) return "მძიმე მოდელი გჭირდება. მეტწონიან მოდელებს ფასითა და სიმძლავრითაც ვადარებთ.";
  if (c.goal==="prepare" && (c.demand==="heavy" || c.heavySoil)) return "მძიმე მიწა ახსენე. ამიტომ ფასის გარდა წონასა და ძრავის სიმძლავრესაც ვადარებთ.";
  if (c.goal==="prepare" && (c.idleYears??0)>=2 && c.soil!=="worked") return "მიწა დიდი ხანია არ დამუშავებულა. მინი მოდელები გამოვრიცხეთ. პირველ ხვნამდე გუთნის თავსებადობა გადაამოწმე.";
  if (c.goal==="prepare" && c.scope==="part" && !c.workArea) return "მიწის გასაფხვიერებლად სხვადასხვა სიგანის მოდელებს გაჩვენებთ. მონაკვეთის ფართობს თუ გვეტყვი, გასავლელ მანძილსაც დაგითვლით.";
  if (c.goal==="prepare" && (c.area || c.uncertainArea)) {
    const purpose=c.planting==="vineyard" ? "ვაზის დარგვამდე" : c.planting==="orchard" || c.planting==="potatoes" ? "დარგვამდე" :
      c.planting==="corn" ? "დათესვამდე" : "";
    const base=purpose ? purpose+" მოტობლოკით მიწას გააფხვიერებ." : "მოტობლოკით მიწას გააფხვიერებ.";
    const intro=c.cover==="grass" ? "ბალახის მოსათიბად სათიბიც დაგჭირდება. " : "";
    return intro+base+" რაც უფრო ფართოა ფრეზი, მით ნაკლები გავლა დაგჭირდება.";
  }
  if (topic==="scope") return c.cover==="grass" ?
    "დათესვისთვის მიწაც მოსამზადებელია. ამიტომ სათიბთან ერთად მოტობლოკსაც გაჩვენებთ." :
    "რიგებს შორის სიგანე გვზღუდავს, ღია ნაკვეთზე კი მნიშვნელოვანია, რამდენი გავლა დაგჭირდება.";
  if (topic==="cut") return "ხეებთან ცელი გამოგადგება, გაზონზე საკრეჭი, ღია მინდორში კი სათიბი მოტობლოკიც.";
  if (topic==="goal") return c.noGrass ? "სათიბი ტექნიკა გამოვრიცხეთ. სხვა საქმეც შეგიძლია აღწერო." : "მაგალითად, თუ ბალახი გაწუხებს, მხოლოდ სათიბ ტექნიკას გაჩვენებთ.";
  if (c.goal==="travel") return "ნაკვეთზე გადასაადგილებლად მოზრდილთა კვადროციკლები შევარჩიეთ.";
  if (c.goal==="prepare" && c.scope==="whole") return "ფართო ფრეზით ნაკლები გავლა დაგჭირდება.";
  if (c.goal==="prepare") return "ნაკვეთის ნაწილისთვის მოტობლოკების შედარება სამუშაო სიგანით შეგიძლია.";
  if (c.cover==="brush") return "ბუჩქების მოსაშორებლად ცელის შერჩევამდე მაღაზიას აჩვენე ამონაყარის ფოტო.";
  if (c.cut==="edges") return "ხეებთან და ღობის გასწვრივ ცელით ვიწრო ადგილებსაც მისწვდები.";
  if (c.cut==="lawn") return "გაზონისთვის შევარჩიეთ მოდელი, რომელსაც ჭრის სიმაღლეს შეუცვლი.";
  return "ღია მინდვრისთვის სათიბი მოტობლოკიც განიხილე. მთელი ნაკვეთის გათიბვამდე გაიგე მექანიზებული თიბვის ფასი.";
}

// An illustrative length at 1 m width, not a prediction of working time or machine capacity.
export function coverageExample(c:PlotContext) {
  if (!c.area || c.scope!=="whole" || (c.goal!=="prepare" && c.goal!=="mow")) return;
  const distance=c.area.sqm;
  const length=distance>=1000 ? Number((distance/1000).toFixed(3))+" კმ" : distance+" მ";
  const operation=c.goal==="mow" ? "გათიბავ" : "დაამუშავებ";
  return "თუ მთელ ფართობს 1 მ სიგანის ზოლებად ერთხელ "+operation+", დაახლოებით "+length+"-ის გავლა მოგიწევს. მობრუნებები და ზოლების გადაფარვა აქ არ ჩაგვითვლია.";
}
