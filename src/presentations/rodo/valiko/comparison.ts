import { comparisonDeltas, type ComparisonRow } from "../../../lib/choices/comparison";
import type { ChoiceProduct } from "../../../lib/choices/types";
import { formatTetri, toTetri } from "../../../lib/money";

type Products = readonly ChoiceProduct[];
type Rows = readonly ComparisonRow[];
type Reading = { title: string; note: string; facts: ComparisonRow[] };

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

function priceReading(products: Products, rows: Rows, facts: ComparisonRow[]): Reading {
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
  const gap = Math.max(...known) - Math.min(...known);
  const title = gap === 0 ? "ფასი ერთია" : products.length === 2
    ? `ფასში სხვაობა — ${formatTetri(gap)}` : `ყველაზე იაფსა და ძვირს შორის სხვაობა — ${formatTetri(gap)}`;
  let note = "მე ჯერ კომპლექტს შევადარებდი. რაც ცალკე გექნება საყიდელი, მოდელის ფასს ისიც მიუმატე.";
  if (gap && !facts.length) note = "აქ ისეთი ტექნიკური სხვაობა არ ჩანს, რაშიც მეტს გადავიხდიდი. ჯერ კომპლექტს და გარანტიას დავაზუსტებდი.";
  else if (gap && products[0]?.productType === "MOTOBLOCK" && facts.some(width)) {
    const widths = facts.find(width);
    const delta = widths && products.length === 2 ? comparisonDeltas(widths, products)[1] : null;
    const widerForLess = delta != null && (known[1] - known[0]) * delta < 0;
    note = widerForLess
      ? "უფრო იაფს მეტი სამუშაო სიგანე უწერია. მე ჯერ იმას გავარკვევდი, ამ სიგანეზე სამუშაოდ ყველა სექცია მოჰყვება თუ ცალკე უნდა ვიყიდო."
      : "მე ჯერ ვიკითხავდი, რა სიგანის ფრეზი მოჰყვება თითოეულს ამ ფასად. თუ დამატებითი სექციები დაგჭირდება, ეგ ხარჯიც მიათვალე.";
  }
  return { title, note, facts: [...priceRows, ...facts] };
}

// Only compare unambiguous catalogue weights. A range, two values for one key,
// or a number without a declared unit is useful to read but unsafe to rank.
function weightReading(products: Products, rows: Rows): Reading {
  const facts = rows.filter(hasWeight);
  const weights = products.map(p => {
    const specs = p.specs.filter(s => "spec:" + s.key === facts[0]?.key);
    const s = specs[0];
    if (specs.length !== 1 || s.num_max != null || s.unit?.trim() !== "კგ") return null;
    const match = s.value.trim().match(/^(\d+(?:[.]\d{1,2})?)(?:\s*კგ)?$/u);
    const weight = match ? Number(match[1]) : 0;
    return Number.isFinite(weight) && weight > 0 ? weight : null;
  });
  const known = weights.filter((w): w is number => w !== null);
  if (facts.length !== 1 || known.length !== products.length) return {
    title: "წონა გადასამოწმებელია", facts,
    note: "ყველა მოდელის წონა ერთნაირი სიზუსტით არ წერია. ჩემთვის ჯერ გასარკვევია, თითოეული რა კომპლექტით აწონეს.",
  };
  const low = Math.min(...known);
  const high = Math.max(...known);
  const lightest = products.filter((_, i) => weights[i] === low);
  const gap = String(Number((high - low).toFixed(2))).replace(".", ",");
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
export function readComparison(question: string, products: Products, rows: Rows): Reading | null {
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
  if (/ღირს|გადახდ|ფას|იაფ|ბიუჯეტ|ძვირ|ლარ|დავამატ|₾/.test(q)) return priceReading(products, rows, highlights(rows));
  if (/განსხვავ|სხვაობ|შევადარ|შეადარ|რომელ.{0,18}(ჯობს|სჯობს|მირჩევ|აირჩევ|ავირჩი|ვიყიდო|შეარჩევ)|უკეთეს|რით ჯობ/.test(q)) {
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
