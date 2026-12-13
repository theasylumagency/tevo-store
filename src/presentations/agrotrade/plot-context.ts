// These facts describe the land. They are never catalog constraints or URL parameters.
export type PlotContext = {
  area?: {sqm:number; label:string};
  idleYears?: number;
  goal?: "prepare" | "mow" | "rows" | "unsure";
  scope?: "whole" | "part";
  cover?: "grass" | "brush" | "clear" | "unknown";
};
export type Topic = "goal" | "scope" | "cover";

export const options = {
  goal: [
    ["prepare","დათესვა ან დარგვა"], ["mow","ბალახის მოთიბვა"],
    ["rows","რიგებს შორის მიწის დამუშავება"], ["unsure","ჯერ არ ვიცი"],
  ],
  scope: [["whole","მთელ ნაკვეთზე"],["part","მხოლოდ ნაწილზე"],["rows","რიგებს შორის"]],
  cover: [["grass","ძირითადად ბალახია"], ["brush","ბუჩქები ან ამონაყარია"],
    ["clear","მიწა თითქმის სუფთაა"], ["unknown","ჯერ არ მინახავს"]],
} as const;

const unsure = /არ ვიცი|ვერ (?:ვხვდები|გადავწყვიტე)|არ მინახავს/;
export function plotAnswer(topic: Topic, raw:string): Partial<PlotContext> | null {
  const t=raw.toLowerCase().trim();
  if (!t || /არ (?:მინდა|მჭირდება|ვაპირებ|არის|მაქვს)|ნუ (?:მირჩევ|შემომთავაზ)/.test(t)) return null;
  if (topic==="goal") {
    const rows=/რიგ(?:ებ)?ს? შორის|რიგთაშორის|მწკრივებს შორის/.test(t);
    const sow=/დათეს|დავთეს|დავრგ|დარგვ|გაშენებ|გავაშენ|დასათეს|დასარგავ|მოვხნა|მოხვნა|სახნავ|გაფხვიერ|დავამუშავ|დამუშავება მინდა/.test(t);
    const mow=/მოთიბ|მოვთიბ|გავთიბ|გათიბ|გასათიბ|გაკრეჭ|გავკრიჭ/.test(t);
    if (mow && sow) return null;
    if (/არ ვიცი (?:ჯერ )?რა (?:გავაკეთო|დავთესო|დავრგო)/.test(t)) return {goal:"unsure"};
    if (mow) return {goal:"mow"};
    if (rows) return {goal:"rows"};
    if (sow) {
      const scope=plotAnswer("scope",t)?.scope;
      return scope ? {goal:"prepare",scope} : {goal:"prepare"};
    }
    const cover=plotAnswer("cover",t)?.cover;
    if (cover && cover!=="unknown") return {goal:"unsure",cover};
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
    if (/ბალახ|სარეველ/.test(t)) return {cover:"grass"};
    if (unsure.test(t)) return {cover:"unknown"};
  }
  return null;
}

export function readPlotContext(normalized:string) {
  const context:PlotContext={};
  const areas = new Map<number,NonNullable<PlotContext["area"]>>();
  // Consume area units before reading linear dimensions (including Georgian მ²).
  const text=normalized.replace(/(?<![\d.,-])((?:დაახლოებით|დაახლ\.?|დაახ\.)\s+)?(\d{1,8}(?:[ \u00a0]\d{3})*(?:\.\d{1,4})?)\s*(ჰექტარ[ა-ჰ]*|ჰა(?:ზე|ს|მდე)?|ha|კვადრატულ[ი]?\s*მეტრ[ა-ჰ]*|კვ\.?\s*მ(?:\.|ეტრ[ა-ჰ]*)?|[მm][²2])(?=$|[^ა-ჰa-z0-9])/gu,
    (_,approx:string,number:string,unit:string)=>{
      const value=Number(number.replace(/\s/g,""));
      const hectares=/^(?:ჰექტარ|ჰა|ha)/.test(unit);
      const sqm=hectares ? Math.round(value*10000) : value;
      if (sqm>0) areas.set(sqm,{sqm,label:(approx?"დაახლოებით ":"")+value+(hectares?" ჰა":" მ²")});
      return " ფართობი ";
    });
  if (areas.size===1) context.area=[...areas.values()][0];
  const idle=text.match(/(?:^|[^\d.,-])(\d{1,2})\s*(?:წელია|წელიწადია|წლის განმავლობაში|წელი|წელიწადი),?\s*(?:რაც\s+)?(?:მიწა(?:ს)?\s+|ნაკვეთ[ის]?\s+)?(?:(?:არ|ვერ|აღარ)\s+(?:დამიმუშავებია|დამუშავებულა|ვამუშავებ|დამიმუშავია|მომიხნავს|მოხნულა)|დაუმუშავებელ|დაუმუშავებლ|მიტოვებულ)/);
  if (idle && Number(idle[1])>0) context.idleYears=Number(idle[1]);
  const goal=plotAnswer("goal",text);
  // Uncertainty about equipment does not mean the farmer has no plans.
  if (goal?.goal!=="unsure") Object.assign(context,goal);
  if (/მთელ(?:ი)? (?:ნაკვეთ|ფართობ|მიწა)|მთლიანად (?:მოვხნა|დავამუშავ)|მხოლოდ ნაწილ/.test(text)) {
    Object.assign(context,plotAnswer("scope",text));
  }
  if (/ბუჩქ|ამონაყარ|ჯაგნარ|ბალახია|ბალახით|სარეველებით|თითქმის სუფთაა/.test(text)) {
    Object.assign(context,plotAnswer("cover",text));
  }
  return {text,context};
}

export function nextTopic(c:PlotContext):Topic|null {
  if (!c.goal) return "goal";
  if (c.goal==="rows") return null;
  if (c.goal==="prepare" && !c.scope) return "scope";
  return c.cover ? null : "cover";
}

export function question(topic:Topic) {
  if (topic==="scope") return "მთელ ნაკვეთზე აპირებ მუშაობას თუ მხოლოდ ნაწილზე?";
  if (topic==="cover") return "ახლა რა მდგომარეობაშია ნაკვეთი?";
  return "რისი გაკეთება გინდა პირველ რიგში?";
}

// An illustrative length at 1 m width, not a prediction of working time or machine capacity.
export function coverageExample(c:PlotContext) {
  if (!c.area || c.scope!=="whole" || c.goal!=="prepare") return;
  const distance=c.area.sqm;
  const length=distance>=1000 ? Number((distance/1000).toFixed(3))+" კმ" : distance+" მ";
  return "თუ მთელ ფართობს 1 მ სიგანის ზოლებად ერთხელ დაამუშავებ, დაახლოებით "+length+"-ის გავლა მოგიწევს. მობრუნებები და ზოლების გადაფარვა აქ არ ჩაგვითვლია.";
}
