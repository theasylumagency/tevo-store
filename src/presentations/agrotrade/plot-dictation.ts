import type { Answers, Input } from "./soil";
import { readPlotContext, nextTopic, question, plotAnswer, type PlotContext, type Topic } from "./plot-context";

// Scribe normally supplies digits. Handle common spoken equivalents for older
// models and corrections, keeping every inferred value visible for review.
const numerals = new Map<string,number>();
const ones = ["ნული","ერთი","ორი","სამი","ოთხი","ხუთი","ექვსი","შვიდი","რვა","ცხრა","ათი",
  "თერთმეტი","თორმეტი","ცამეტი","თოთხმეტი","თხუთმეტი","თექვსმეტი","ჩვიდმეტი","თვრამეტი","ცხრამეტი"];
const scores = ["","ოცი","ორმოცი","სამოცი","ოთხმოცი"];
const hundreds = ["","ასი","ორასი","სამასი","ოთხასი","ხუთასი","ექვსასი","შვიდასი","რვაასი","ცხრაასი"];
for (let n=0;n<100;n++) {
  const prefix = scores[Math.floor(n/20)];
  const word = !prefix ? ones[n] : n%20 ? prefix.slice(0,-1)+"და"+ones[n%20] : prefix;
  numerals.set(word,n);
}
hundreds.slice(1).forEach((word,i)=>{
  numerals.set(word,(i+1)*100);
  numerals.set(word.slice(0,-1),(i+1)*100);
});

export function normalize(raw: string) {
  return raw.slice(0,1600).toLowerCase()
    .replace(/(\d)[,.](\d{3})(?=\s*(?:ლარ|₾|[-–—]|$))/g,"$1$2")
    .replace(/(\d),(\d)/g,"$1.$2")
    .replace(/(\d)[\s\u00a0](\d{3})(?=\s*(?:ლარ|₾|[-–—]|$))/g,"$1$2")
    .replace(/(\d+)\s*[-–]\s*\1(?=\s*(?:სმ|სანტიმეტრ))/g,"$1")
    .replace(/ათ[- ]ათი?/g,"10")
    .replace(/[ა-ჰ]+/g,w=>String(numerals.get(w)??w))
    .replace(/(?:(\d+)\s+)?ათას(?:ი)?(?![ა-ჰ])/g,(_,n)=>String(Number(n??1)*1000))
    .replace(/(\d+000)\s+([1-9]00)(?!\d)/g,(_,a,b)=>String(+a + +b))
    .replace(/(\d+00)\s+([1-9]\d?)(?!\d)/g,(_,a,b)=>String(+a + +b))
    // A single measurement may use both units. Do not add a separate depth or margin.
    .replace(/(?<![\d.,-])(\d{1,6})\s*(?:მეტრი|მ)\s+(?:და\s+)?(\d{1,2})\s*(?:სანტიმეტრ[ა-ჰ]*|სმ[ა-ჰ]*)(?![ა-ჰ])(?!\s*(?:სიღრმ|ღრმად|თითო|ორივე მხარ|ვტოვებ|დავტოვებ))/g,
      (_,m,cm)=>String(Number(m)*100+Number(cm))+" სმ")
    .replace(/\s+/g," ").trim();
}

const cues: [Input,RegExp][] = [
  ["margin",/თითო(?:ეულ)? მხარ|ორივე მხარ|თითო(?:ეულ)? გვერდ|აქეთ.?იქით|თითო მხრ|თითო$|ვტოვებ|დავტოვებ/],
  ["depth",/სიღრმ|ღრმად/],
  ["spacing",/რიგ(?:ებ)?ს? შორის|რიგთაშორის|რიგებს? შუა|რიგების დაშორება|რიგიდან რიგამდე/],
  ["width",/სამუშაო სიგან|სამუშაო ზოლ|ფრეზის სიგან|ერთ(?:ი)? გავლ|კვალის სიგან/],
  ["span",/ნაკვეთის სიგან|ნაკვეთი სიგან|ნაკვეთზე სიგან|მიწის სიგან|ნაკვეთი მაქვს სიგან/],
];

export function understandPlot(raw: string) {
  const {text:source,context}=readPlotContext(normalize(raw));
  const fields: Partial<Answers> = {};
  const ambiguous = new Set<Input>();
  const text=source.replace(/(?<![\d.,-])(\d{1,8}(?:\.\d{1,2})?)\s*(?:ლარ(?:ი|ის)?|₾|gel)?\s*(?:-?დან\s*|[-–—]\s*)(\d{1,8}(?:\.\d{1,2})?)\s*(?:ლარ(?:ი|ის)?|₾|gel)?(?:-?მდე)?(?!\d)(?!\s*(?:სმ|სანტიმეტრ|მეტრ|ჰექტარ|ჰა|სოტკ|წელ|მ²|cm))/gu,
    (phrase,low,high)=>{
      if (!/ბიუჯეტ|ფასი|ლარ|₾|gel/.test(source) && (+low<100 || +high<100)) return phrase;
      set("minBudget",+low);set("budget",+high);
      return " ";
    });
  if (/^(?:ბიუჯეტი\s*)?\d{3,7}(?:-?მდე)?$/.test(text.trim()) || /ბიუჯეტ[ა-ჰ]*\s+\d{3,7}/.test(text)) {
    const cap=text.match(/(?:ბიუჯეტ[ა-ჰ]*\s+|^)(\d{3,7})/);
    if (cap) set("budget",Number(cap[1]));
  }
  const rows = /რიგებს შორის|რიგს შორის|რიგთაშორის|რიგების დაშორება|რიგიდან რიგამდე/.test(text);
  const open = /ღია ნაკვეთ|ღია მინდორ|გაშლილ ნაკვეთ|რიგები არ/.test(text);
  const first = /პირველი (?:მო)?ხვნა|პირველად (?:უნდა )?(?:ვამუშავ|დავამუშავ|დამუშავ|ვხნავ|მოვხნა)|დაუმუშავებელ|ყამირ|არ დამუშავებულ/.test(text);
  const worked = /უკვე დამუშავებულ|მიწა დამუშავებულ|დამუშავებული (?:მიწა|ნიადაგი)|გაფხვიერება/.test(text);
  const ploughed=/(?:უკვე |ადრე )?(?:მოხნული|მოვხანი|დავხანი)|ადრე დამუშავებულ/.test(text);
  const unploughed=/მოსახნავ|ჯერ არ (?:არის )?მოხნულ|არ მომიხნავს|ყამირ/.test(text);
  if (unploughed && (!context.idleYears || /მოსახნავ|ყამირ/.test(text))) fields.soil="first";
  else if (ploughed || (worked && !/არ არის დამუშავებული|დაუმუშავებელი მიწა/.test(text))) fields.soil="worked";
  else if (first && !worked && !context.idleYears) fields.soil="first";
  if (open!==rows) fields.plot = open ? "open" : "rows";

  function set(key:Input, value:number) {
    const parsed = String(Number(value.toFixed(2)));
    if (ambiguous.has(key) || (fields[key]!==undefined && fields[key]!==parsed)) {
      ambiguous.add(key);
      delete fields[key];
    } else if (value>=0 && (key==="margin" || value>0) && value<=99999999) fields[key]=parsed;
  }

  // A bare distance is in cm only with an explicit per-side cue. A stated
  // unit, range, fraction or price must never turn into a second measurement.
  for(const [,value] of text.matchAll(/თითო(?:ეულ)? (?:მხარეს|გვერდზე)\s*(?:ვტოვებ\s+|დავტოვებ\s+)?(\d{1,8}(?:\.\d{1,2})?)(?=\s*(?:$|[,.!?;](?!\d)|(?:ვტოვებ|დავტოვებ|და|უნდა|დარჩეს|ბიუჯეტ[ა-ჰ]*)(?![ა-ჰ])))/gu)) {
    set("margin",Number(value));
  }
  for(const item of text.matchAll(/(?<![\d.,-])(\d+(?:\.\d{1,2})?)\s*(ლარ[ა-ჰ]*|₾|სანტიმეტრ[ა-ჰ]*|სმ[ა-ჰ]*|მეტრ[ა-ჰ]*|მ(?![ა-ჰ²2])|cm|gel)/gu)){
    const [,number,unit] = item;
    const before = text.slice(0,item.index).split(/[\d,;.!?]/).pop()!.trim().slice(-47);
    const after = text.slice(item.index!+item[0].length).split(/[\d,;.!?]/)[0].trim().slice(0,32);
    if (/(?:არ მინდა|არ არის|არა|დან|ან|-)$/.test(before) || /^(-?დან|არა(?:\s|$)|არ არის)/.test(after)) continue;
    if (/ლარ|₾|gel/.test(unit)) { set(/დან$/.test(unit) || /^-?დან/.test(after)?"minBudget":"budget",Number(number)); continue; }
    const cm = Number(number) * (unit.startsWith("მ") ? 100 : 1);
    const cue = cues.find(([,re])=>re.test(before)) ?? cues.find(([,re])=>re.test(after));
    if (cue) set(cue[0],cue[0]==="span" ? cm/100 : cm);
    else if (((open || /ნაკვეთი|მიწა/.test(before)) && /სიგან/.test(before+after)) || /სიგანის (?:ნაკვეთი|მიწა)/.test(after)) set("span",cm/100);
  }
  if (fields.spacing || fields.margin) fields.plot="rows";
  if (fields.span) fields.plot="open";
  if (fields.plot==="rows" && !context.task) context.goal="rows";
  const priceOnlyIntent=!context.goal && !context.task && !fields.soil && !fields.width && !fields.depth && !fields.span && !!(fields.minBudget || fields.budget);
  if (!context.goal && !context.task && !context.cover && (fields.minBudget || fields.budget || fields.depth || fields.width || fields.span || fields.soil)) context.goal="prepare";
  const conflict = (open && rows) || (!!fields.span && (!!fields.spacing || !!fields.margin || rows)) ||
    (!!fields.width && (!!fields.spacing || !!fields.margin)) || (open && !!(fields.spacing || fields.margin));
  if (conflict) {
    delete fields.plot;
    for (const k of ["spacing","margin","span","width"] as const) delete fields[k];
  }
  const labels = [
    context.area?.label,
    context.idleYears && context.idleYears+" წელია მიწა არ დამუშავებულა",
    fields.plot && (fields.plot==="rows" ? "რიგებს შორის" : "ღია ნაკვეთი"),
    fields.spacing && "მანძილი "+fields.spacing+" სმ",
    fields.margin && "თითო მხარეს "+fields.margin+" სმ",
    fields.span && "ნაკვეთი "+fields.span+" მ სიგანის",
    fields.width && "სამუშაო სიგანე "+fields.width+" სმ",
    fields.depth && "სიღრმე "+fields.depth+" სმ",
    fields.budget && "ბიუჯეტი "+fields.budget+" ₾",
    fields.soil && (fields.soil==="first" ? "პირველი დამუშავება" : "დამუშავებული მიწა"),
  ].filter(Boolean);
  const guided = !!raw.trim() && !conflict && !ambiguous.size;
  const topic=nextTopic(context);
  const note = conflict || ambiguous.size ? "ზოგი მონაცემი ორაზროვანია. გადაამოწმე ზომები და თანხა." :
    guided && topic ? (context.area ? "ფართობი გავითვალისწინეთ. " : "")+question(topic) :
    guided && context.area && context.goal==="prepare" ? "ფართობი გავითვალისწინეთ. შეადარე სამუშაო სიგანე და გასავლელი მანძილი." :
    fields.spacing && !fields.margin ? "რამდენ სანტიმეტრს დატოვებ თითო მხარეს?" :
    labels.length ? "გადაამოწმე მონაცემები. დანარჩენი ველები შეგიძლია ხელით შეავსო." :
    "მომიყევი, რას აპირებ ნაკვეთზე.";
  return {fields,labels,note,context,guided,priceOnlyIntent};
}

// A spoken reply may contain more facts than the one we asked about.
// Preserve the original plot area if a later reply describes just a section.
export function followUp(current:PlotContext, topic:Topic, raw:string):PlotContext|null {
  const normalized=normalize(raw);
  const {context}=readPlotContext(normalized);
  if (current.uncertainArea && /^\d+(?:\.\d+)?[.!?]?$/.test(normalized)) {
    const hectares=Number(normalized.replace(/[.!?]$/,""));
    if (hectares>0) context.area={sqm:Math.round(hectares*10000),label:hectares+" ჰა"};
  }
  const direct=plotAnswer(topic,raw) ?? (current.goal==="prepare" ? plotAnswer("scope",raw) : null);
  const part=current.scope==="part" || /ნაწილ|მონაკვეთ|მხოლოდ|აქედან/.test(raw);
  if (current.area && part && context.area && !context.workArea && !/შევცდი|სულ მაქვს|სინამდვილეში/.test(raw)) {
    if (context.area.sqm>current.area.sqm) return null;
    context.scope="part";
    context.workArea=context.area;
    delete context.area;
  }
  // A new objective can replace the question in progress, e.g. sowing after mowing.
  const patch={...direct,...context};
  if (patch.goal==="unsure" && current.goal==="mow" && patch.cover==="grass") delete patch.goal;
  if (context.goal && current.goal!==context.goal && !context.scope) delete patch.scope;
  if (context.goal && context.goal!=="mow") delete patch.cut;
  return Object.keys(patch).length ? patch : null;
}

/** Short answers refer to the current question, not to the entire plot description. */
export function rowDistance(raw:string, key:"spacing"|"margin") {
  const cue=key==="spacing" ? "რიგებს შორის " : "თითო მხარეს ";
  const text=normalize(raw).replace(/[.!?]+$/,"").trim();
  if (/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) return key==="margin" || +text>0 ? String(Number(text)) : undefined;
  const metric=text.match(/^(?:(\d+)\s+)?მეტრი(?:ა)?\s+და\s+(\d{1,2})(?:\s*სმ|\s+სანტიმეტრ[ა-ჰ]*)?$/);
  if (metric) return String(Number(metric[1]??1)*100+Number(metric[2]));
  if (!/^\d+(?:\.\d+)?\s*(?:მეტრ[ა-ჰ]*|მ|სმ[ა-ჰ]*|სანტიმეტრ[ა-ჰ]*|cm)$/.test(text)) return;
  return understandPlot(cue+text).fields[key];
}

export function mergePlot(current: Answers, fields: Partial<Answers>): Answers {
  const next = {...current};
  if (fields.plot && fields.plot!==next.plot) {
    next.spacing = next.margin = next.width = next.span = "";
  }
  if (fields.width) next.spacing = next.margin = "";
  if (fields.spacing || fields.margin) next.width = "";
  return {...next,...fields};
}
