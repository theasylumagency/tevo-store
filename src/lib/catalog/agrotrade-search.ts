// Match the job, never infer that a model is suitable for a specific plot or part.
const jobs = [
  ["soil", /(?:მო|გადა|და|გადამო|ავ|გა)ვ?ხნ|ხვნა|სახნავ|გადასახნ|გადასახვნ|(?:გა|და)ს?ა?ვ?ფრეზ|ფრეზვა|(?:გა|და)ვ?ფხვიერ|გასაფხვიერ|(?:მიწ|სოტკ|ჰექტ|ნაკვეთ|ბოსტ|ჰა\b|ვენახ).{0,25}(?:დამუშავ|დასამუშავ|დავამუშა|ბარვ|მოვბარ)|(?:დავამუშა|მოვბარ).{0,20}(?:მიწ|ბოსტ|ნაკვეთ)/],
  ["grass", /(?:გა|მო|და|გადა)ვ?თიბ|(?:გასა|მოსა)თიბ|სათიბი|თიბვა|(?:ბალახ|გაზონ|სარეველ).{0,30}(?:კრეჭ|კრიჭ|გათიბ|თიბ|გაჭრ)|(?:გავკრიჭ|გავკრეჭ).{0,24}(?:გაზონ|ბალახ)/],
  ["water", /მორწყვ|მოვრწყ|მოსარწყავ|(?:წყალ|წყლ|ჭი[სდ]|ჭიდან|მდინარ).{0,38}(?:ქაჩ|გადატუმბ|ამოსატუმბ|ამოტან|ამოსატან|ამოვიტან|მივაწოდ)|(?:ამო|გადა)ვ?(?:ქაჩ|ტუმბ).{0,28}(?:წყალ|ჭი|მდინარ)/],
  ["spray", /შეწამვლ|შევწამლ|შესაწამლ|შესასხურ|შევასხურ|შესხურებ|ვწამლავ/],
  ["power", /(?:დენი|ელექტროენერგია).{0,26}(?:არ მაქვს|არ არის|მეთიშ|ითიშ|გამეთიშ|მიდის|გათიშ|წყდება)|(?:არ მაქვს|გათიშულია|გამეთიშა)\s+დენი|სარეზერვო (?:დენი|კვება)/],
] as const;

export function farmWork(query: string) {
  const q = query.toLowerCase().replace(/\s+/g, " ").trim();
  if (/არ (?:მინდა|მჭირდება|ვეძებ|ვაპირებ)|ნუ შემომთავაზ|ნაწილ|საბურავ|ღვედი|კამერა|გუთან|ღერძ|აქედან|შევადარ|ბალახის საკრეჭი|გაზონის საკრეჭი/.test(q)) return;
  const matched = jobs.filter(([, pattern]) => pattern.test(q));
  return matched.length === 1 ? matched[0][0] : undefined;
}

/** A model code in a parts enquiry is a filter for the picker, never a fit claim. */
export function partsQuery(query: string) {
  if (!/(?:ნაწილ|საბურავ|კამერ|ბორბალ|ღვედ|ფილტრ|ჩემს მოტობლოკ|მოტობლოკი (?:უკვე )?მაქვს)/i.test(query)) return;
  const code = query.match(/(?:^|[^a-z0-9])((?:[a-z]+[-]?)?\d{2,5}[a-z]+(?:-?[a-z0-9]+)*|[a-z]+-?\d{2,5})(?![a-z0-9])/i);
  return { model: code?.[1] ?? "" };
}

export function farmBudget(query: string) {
  const match = query.match(/(?:^|[^\d.,])(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:ლარამდე|₾\s*[-–]?მდე|ლარის ფარგლებში)/);
  return match ? Number(match[1].replace(/\s/g, "") + "." + (match[2] ?? "0")) : undefined;
}

const guides: Record<string, { label: string; href: string }> = {
  soil: { label: "შეარჩიე მოტობლოკი ნაკვეთის მიხედვით", href: "/choose/plot" },
  grass: { label: "რას მივაქციო ყურადღება სათიბის არჩევისას?", href: "/choose/grass" },
  water: { label: "როგორ შევარჩიო წყლის ტუმბო?", href: "/choose/water" },
  spray: { label: "როგორ შევარჩიო შემასხურებელი?", href: "/choose/spray" },
  power: { label: "როგორ შევარჩიო გენერატორი?", href: "/choose/power" },
};
export function workGuide(intent: string | undefined, type?: string) {
  const task = intent ?? (type === "MOTOBLOCK" ? "soil" : undefined);
  return task && Object.hasOwn(guides, task) ? guides[task] : undefined;
}

export function describesPlot(query: string) {
  return /(?:სოტკ|ჰექტარ|\d\s*ჰა(?:\s|$)|\d\s*(?:მ²|კვ\.?\s*მ)|რიგებს? შორის|რიგებშ|მეტრიან.{0,8}რიგ)/.test(query)
    && !/(?:[a-z][-_.]?\d|\d[-_.]?[a-z]|\d{6}|ნაწილ|საბურავ|სასუქ|მორწყვ|შეწამ|ტუმბ|გენერატორ|ტრაქტორ|შემასხურ|თიბვა არ|არ მინდა)/i.test(query);
}
