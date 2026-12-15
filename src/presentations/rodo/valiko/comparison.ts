import type { ComparisonRow } from "../../../lib/choices/comparison";
import type { ChoiceProduct } from "../../../lib/choices/types";
import { formatTetri, toTetri } from "../../../lib/money";
import { readingOf } from "./measurement";

type Products = readonly ChoiceProduct[];
type Rows = readonly ComparisonRow[];
type Reading = { title: string; note: string; facts: ComparisonRow[]; priorities?: Priority[]; recommendedId?: string };

const PRICE = "ღირს მეტის გადახდა?";
const DIFFERENCE = "რით განსხვავდება?";
const WEIGHT = "რომელი უფრო მსუბუქია?";
const WIDTH = "რიგებში რომელი გამოდგება?";
const hasWeight = (r: ComparisonRow) => r.key === "spec:weight_kg" || r.label === "წონა";
const technical = (r: ComparisonRow) => r.kind === "attribute" || r.kind === "spec";
const documented = (r: ComparisonRow) => r.values.every(v => v !== null);
const power = (r: ComparisonRow) => r.key.startsWith("spec:power_") || r.label === "სიმძლავრე";
const width = (r: ComparisonRow) => r.key === "spec:working_width_cm" || r.label === "დამუშავების სიგანე";

export function comparisonQuestions(products: Products, rows: Rows) {
  const choices = [DIFFERENCE];
  if (rows.some(r => r.kind === "price" && documented(r) && r.different)) choices.push(PRICE);
  if (products[0]?.productType === "MOTOBLOCK" && rows.some(width)) choices.push(WIDTH);
  else if (rows.some(hasWeight)) choices.push(WEIGHT);
  return choices;
}

// Rank documented differences ahead of incomplete fields. Do not treat a blank as a disadvantage.
function highlights(rows: Rows) {
  const priorities = [width, hasWeight, power, (r: ComparisonRow) => r.key === "spec:working_depth_cm"];
  const rank = (r: ComparisonRow) => {
    const index = priorities.findIndex(matches => matches(r));
    return index < 0 ? priorities.length : index;
  };
  return rows.filter(r => technical(r) && r.different && documented(r)).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
}

type Priority = { key: string; label: string };
type Criterion = Priority & {
  unit: string;
  direction: "min" | "max";
  advantage: (difference: string) => string;
  context: string;
};

const criteria: Criterion[] = [
  {
    key: "weight_kg", label: "ნაკლები წონა გადატანისას", unit: "კგ", direction: "min",
    advantage: gap => `${gap} კგ-ით მსუბუქია`,
    context: "იმასაც დავაზუსტებდი, ორივე ერთნაირი კომპლექტით აწონეს თუ არა.",
  },
  {
    key: "working_width_cm", label: "მეტი სამუშაო სიგანე", unit: "სმ", direction: "max",
    advantage: gap => `${gap} სმ-ით მეტი სამუშაო სიგანე აქვს`,
    context: "ღია ნაკვეთზე შეიძლება ნაკლები გავლა დაგჭირდეს. ჯერ ვიკითხავდი, ამ სიგანისთვის ყველა სექცია მოჰყვება თუ არა.",
  },
  {
    key: "power_hp", label: "მეტი სიმძლავრე", unit: "ცხ.ძ.", direction: "max",
    advantage: gap => `${gap} ცხ.ძ.-ით მეტი სიმძლავრე აქვს`,
    context: "თუ კონკრეტული დანადგარისთვის არჩევ, მის მოთხოვნებსა და შეერთების ტიპსაც გადავამოწმებდი.",
  },
];

// Rank only complete, positive measurements in one declared unit. Never
// interpolate a range or silently prefer a conflicting machine-readable value.
function measurements(products: Products, row: ComparisonRow, unit: string): number[] | null {
  if (row.kind !== "spec" || !documented(row) || row.values.length !== products.length) return null;
  const values: number[] = [];
  let rpm: string | undefined;
  for (const p of products) {
    const specs = p.specs.filter(s => "spec:" + s.key === row.key);
    if (specs.length !== 1) return null;
    const reading = readingOf(specs[0], unit);
    if (!reading || (values.length > 0 && reading.rpm !== rpm)) return null;
    rpm = reading.rpm;
    values.push(reading.value);
  }
  return values;
}

const decimal = (n: number) => String(Number(n.toFixed(2))).replace(".", ",");
const modelName = (p: ChoiceProduct) => p.name.replace(/^მოტობლოკი\s+/u, "");

// The customer's explicit priority determines suitability. Price is used
// only afterwards to explain the cost against the next closest option.
function advantages(products: Products, rows: Rows) {
  if (products.some(p => p.availability === "out_of_stock")) return [];
  return criteria.flatMap(criterion => {
    if (criterion.key === "working_width_cm" && products[0].productType !== "MOTOBLOCK") return [];
    const row = rows.find(r => r.key === "spec:" + criterion.key);
    if (!row?.different) return [];
    const values = measurements(products, row, criterion.unit);
    if (!values) return [];
    const order = criterion.direction === "min" ? 1 : -1;
    const [best, next] = values.map((_, i) => i).sort((a, b) =>
      order * (values[a] - values[b]) || products[a].id.localeCompare(products[b].id));
    if (values[best] === values[next]) return [];
    const gap = decimal(Math.abs(values[best] - values[next]));
    return [{ criterion, best, next, row, benefit: criterion.advantage(gap) }];
  });
}

function priceReading(products: Products, rows: Rows, priority: string): Reading {
  const prices = products.map(({ price }) => {
    const current = price.promo ?? price.base;
    if (price.currency !== "GEL" || price.base === null || current === null || !Number.isFinite(current) || current < 0) return null;
    return toTetri(current);
  });
  const priceRows = rows.filter(r => r.kind === "price");
  if (prices.some(p => p === null)) return {
    title: "ფასი დასაზუსტებელია",
    note: "ყველა ფასი არ გვაქვს. ჯერ გამოტოვებულ ფასს გავარკვევდი და მერე შევადარებდი მთლიან ხარჯს.",
    facts: priceRows,
  };
  const known = prices.filter((p): p is number => p !== null);
  const facts = highlights(rows);
  const options = advantages(products, rows);
  const priorities = options.map(({ criterion: { key, label } }) => ({ key, label }));
  const selected = options.find(o => o.criterion.key === priority);
  if (selected) {
    const { best, next, row, benefit, criterion } = selected;
    const extra = known[best] - known[next];
    const cost = extra === 0 ? "ფასი იგივეა" : `${formatTetri(Math.abs(extra))}-ით ${extra > 0 ? "მეტი" : "ნაკლები"} ღირს`;
    return {
      title: `ჩემი არჩევანი — ${modelName(products[best])}`,
      note: `${modelName(products[next])}-თან შედარებით ${benefit}. ${cost}. ${criterion.context}`,
      facts: [...priceRows, row, ...facts.filter(r => r !== row).slice(0, 2)],
      priorities,
      recommendedId: products[best].id,
    };
  }
  const gap = Math.max(...known) - Math.min(...known);
  const title = gap === 0 ? "ფასი ერთია" : products.length === 2
    ? `ფასში სხვაობა — ${formatTetri(gap)}` : `ყველაზე იაფსა და ძვირს შორის სხვაობა — ${formatTetri(gap)}`;
  const unavailable = products.filter(p => p.availability === "out_of_stock");
  if (unavailable.length) {
    const note = unavailable.length === products.length
      ? "ამ მოდელებიდან ახლა არცერთი არ გვაქვს მარაგში. მახასიათებლები შეგვიძლია შევადაროთ."
      : "ყველა მოდელი არ გვაქვს მარაგში. არჩევამდე იმასაც გავარკვევდი, როდის დაგჭირდება.";
    return { title, note, facts: [...priceRows, ...facts], priorities };
  }
  // When each model has a distinct advantage, show both before asking for a priority.
  const other = options.find(o => o.best !== options[0].best);
  const summary = other ? [options[0], other] : options.slice(0, 2);
  const note = products.length === 2 && options.length
    ? summary.map(o => `${modelName(products[o.best])}${o.criterion.direction === "min" ? "" : "-ს"} ${o.benefit}.`).join(" ")
    : options.length ? "მე იმ მახასიათებლით დავიწყებდი, რომელიც შენს საქმეში გადამწყვეტია."
      : "ამ მონაცემებით ერთს ვერ გამოვარჩევ. ჯერ კომპლექტს და გარანტიას შევადარებდი.";
  return { title, note, facts: [...priceRows, ...facts], priorities };
}

function weightReading(products: Products, rows: Rows): Reading {
  const facts = rows.filter(hasWeight);
  const weights = facts.length === 1 ? measurements(products, facts[0], "კგ") : null;
  if (!weights) return {
    title: "წონა გადასამოწმებელია", facts,
    note: "ყველა მოდელის წონა ერთნაირი სიზუსტით არ წერია. ჩემთვის ჯერ გასარკვევია, თითოეული რა კომპლექტით აწონეს.",
  };
  const low = Math.min(...weights);
  const high = Math.max(...weights);
  const lightest = products.filter((_, i) => weights[i] === low);
  const gap = decimal(high - low);
  const title = low === high ? "მითითებული წონა ერთია"
    : lightest.length === 1 && products.length === 2 ? `${lightest[0].name} ${gap} კგ-ით მსუბუქია`
      : `ყველაზე მსუბუქსა და მძიმეს შორის სხვაობა ${gap} კგ-ია`;
  return { title, facts, note: "თუ ხშირად მოგიწევს გადატანა, ისიც გაარკვიე, რა შედის მითითებულ წონაში. მე ერთნაირი კომპლექტით აწონილებს შევადარებდი." };
}

function field(title: string, note: string, facts: ComparisonRow[]): Reading {
  return facts.length ? { title, note, facts } : {
    title: "ეს მონაცემი ცხრილში არ ჩანს", note: "მე ამას ჯერ გადავამოწმებდი. ცარიელი გრაფიდან დასკვნას ვერ გამოვიტან.", facts: [],
  };
}

/** One local reading of this selection, with no generated or external product facts. */
export function readComparison(question: string, products: Products, rows: Rows, priority = ""): Reading | null {
  const q = question.trim().toLowerCase();
  if (!q || products.length < 2 || !rows.length || products.some(p => p.productType !== products[0].productType)) return null;
  const motoblocks = products[0].productType === "MOTOBLOCK";
  if (motoblocks && /რიგებ|რიგში|ვენახ|ვიწრო|დაეტევ|გაეტევ|ჩაეტევ|სიგან|განიერ|ფართო/.test(q)) {
    return {
      title: "მე ჯერ ყველაზე ვიწრო ადგილს გავზომავდი",
      note: "ფრეზის სამუშაო სიგანე ერთია, მოტობლოკის სიგანე ბორბლებიანად — მეორე. ორივე ზომა გადაამოწმე და მცენარეებსაც დაუტოვე ადგილი.",
      facts: rows.filter(r => width(r) || r.key === "spec:dimensions"),
    };
  }
  if (/წონა|წონით|იწონ|მსუბუქ|მძიმე|კილოგრამ/.test(q) && !/მძიმე (მიწ|ნიადაგ)/.test(q)) return weightReading(products, rows);
  if (/გამძლე|გაძლებს|გამიძლ|რესურს|გაფუჭ/.test(q)) return {
    title: "გამძლეობას ამ ცხრილით ვერ გავარჩევ",
    note: "მე ორივე საკითხს გავარკვევდი — რას ფარავს გარანტია და რამდენად იშოვება ცვეთადი ნაწილები.",
    facts: rows.filter(r => r.label.includes("გარანტი")),
  };
  if (motoblocks && /თიხ|მძიმე (მიწ|ნიადაგ)|ყამირ|დაუმუშავ|ხვნა|მოვხნა/.test(q)) return {
    title: "ჯერ გასარკვევია, პირველად ხნავ თუ უკვე მოხნულს აფხვიერებ",
    note: "თუ ხვნა გჭირდება, გუთნის თავსებადობაც გადაამოწმე. მარტო ამ ცხრილით ვერ ვიტყვი, რომელი მოერევა შენს მიწას.",
    facts: rows.filter(r => power(r) || hasWeight(r)).slice(0, 3),
  };
  if (/თავსებად|მოერგ|მიდის თუ|მოუხდ|გუთან/.test(q)) return {
    title: "შეერთების ზომასაც დავაზუსტებდი",
    note: "ზუსტ მოდელს და შეერთების ტიპს ერთად გადავამოწმებდი. ამ მონაცემებით თავსებადობას ვერ დავადასტურებ.",
    facts: rows.filter(r => /ღერძ|ზომა|შეერთებ/.test(r.label)).slice(0, 3),
  };
  if (/მოჰყვ|მოყვ|კომპლექტ|შედის/.test(q)) return field("რა შედის ფასში",
    "რაც აქ არ წერია, ცალკე დააზუსტე. შეიძლება მოჰყვებოდეს და ჩამონათვალში აკლდეს.",
    rows.filter(r => r.key === "spec:included" || /კომპლექტ/.test(r.label)));
  // For an explicit priority the table can compute both differences exactly.
  // A request with competing needs or a negation stays open for a free-form answer.
  if (/რომელ|ავირჩი|მირჩევ|გადახდა/.test(q) && !/(?:^|\s)(?:არ|ვერ|ნუ|არა)(?:\s|[.,?!]|$)/.test(q)) {
    const carry = /გადასატან|გადატანა მიწევ|ხშირად გადამაქვს/.test(q);
    const strength = /მეტი სიმძლავრ|სიმძლავრეა გადამწყვეტი|უფრო მძლავრ/.test(q);
    if (carry !== strength && !/ბიუჯეტ|ლარ|₾|შევძლებ|კომპლექტ/.test(q)) {
      const choice = priceReading(products, rows, priority || (carry ? "weight_kg" : "power_hp"));
      if (choice.recommendedId) return choice;
    }
  }
  if (/სიმძლავრ|ძლიერ|ცხენის ძალ|მძლავრ/.test(q)) {
    const powers = rows.filter(power);
    const note = powers.length > 1 ? "ერთეულს დახედე. ცხენის ძალასა და კილოვატში ჩაწერილ რიცხვებს პირდაპირ ვერ შეადარებ."
      : motoblocks ? "ცხენის ძალასთან ერთად იმასაც ვნახავდი, რა სიგანის ფრეზით და რა მიწაზე მომიწევს მუშაობა."
        : "იმასაც გავარკვევდი, რა დატვირთვაზეა გაზომილი ეს სიმძლავრე.";
    return field("სიმძლავრე", note, powers);
  }
  if (/მარაგ|ხელმისაწვდომ|გაქვთ/.test(q)) return field("ხელმისაწვდომობა",
    "აქ თითოეული მოდელის მიმდინარე სტატუსი ჩანს.", rows.filter(r => r.kind === "availability"));
  if (/გარანტი/.test(q)) return field("გარანტია", "ვადასთან ერთად ისიც ნახე, რას ფარავს გარანტია.",
    rows.filter(r => r.label.includes("გარანტი")));
  if (/ღირს|გადახდ|ფას|იაფ|ბიუჯეტ|ძვირ|ლარ|დავამატ|₾|რომელ.{0,18}(მირჩევ|აირჩევ|ავირჩი|ვიყიდო|შეარჩევ|ჯობს|სჯობს)/.test(q)) return priceReading(products, rows, priority);
  if (/განსხვავ|სხვაობ|შევადარ|შეადარ|უკეთეს|რით ჯობ/.test(q)) {
    const facts = highlights(rows);
    return {
      title: facts.length ? "ჯერ ამას შევადარებდი" : "ტექნიკური სხვაობა ჯერ არ ჩანს",
      note: !facts.length ? "რაც ყველას უწერია, იქ განსხვავება ვერ ვნახე. დანარჩენი მახასიათებლები დასაზუსტებელია."
        : motoblocks && facts.some(width) ? "ღია ნაკვეთზე განიერი ფრეზით შეიძლება ნაკლები გავლა დაგჭირდეს. ვენახში კი ჯერ რიგებს შორის თავისუფალ ადგილს გავზომავდი."
        : "მე იმ განსხვავებას მივაქცევდი ყურადღებას, რომელიც ყოველდღიურ საქმეს გაგიადვილებს.",
      facts: facts.length ? facts : rows.filter(r => technical(r) && !documented(r)).slice(0, 3),
    };
  }
  const exact = rows.filter(r => r.label.length >= 3 && q.includes(r.label.toLowerCase()));
  if (exact.length) return field("ცხრილის მიხედვით", "აქ ის მონაცემებია, რაც მოდელებს უწერია.", exact.slice(0, 3));
  return {
    title: "ამაზე ზუსტ პასუხს ვერ გეტყვი",
    note: "აქ შერჩეული მოდელების მონაცემებს ვადარებ. სცადე ცხრილიდან მახასიათებლის სახელის მითითება.", facts: [],
  };
}
