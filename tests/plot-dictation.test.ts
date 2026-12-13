import { test } from "node:test";
import assert from "node:assert/strict";
import { followUp, mergePlot, rowDistance, understandPlot } from "../src/presentations/agrotrade/plot-dictation";
import { coverageExample, nextTopic, plotAnswer } from "../src/presentations/agrotrade/plot-context";
import { initialPlot, limits, plotHref } from "../src/presentations/agrotrade/soil";

test("spoken number words, unit conversions and a margin yield a strict working width",()=>{
  const proposal = understandPlot("ვენახში რიგებს შორის ოთხმოცდაათი სანტიმეტრი მაქვს, აქეთ-იქით ათ-ათი სანტიმეტრი მინდა დავტოვო. სიღრმე ოცი სანტიმეტრი. ბიუჯეტი ათას ხუთასი ლარი.");
  assert.deepEqual(proposal.fields,{plot:"rows",spacing:"90",margin:"10",depth:"20",budget:"1500"});
  assert.equal(limits(mergePlot(initialPlot,proposal.fields))?.width,70);
  assert.equal(understandPlot("რიგებს შორის 1,2 მეტრია").fields.spacing,"120");
  assert.equal(understandPlot("რიგებს შორის 90 სმ, თითო მხარეს 10-10 სმ").fields.margin,"10");
});

test("compound lengths are a single measurement, distinct from depth and margins",()=>{
  for (const text of ["1 მეტრი და 20 სანტიმეტრია","ერთი მეტრი და ოცი სანტიმეტრი","1 მ 20 სმ","1.2 მეტრია","1,20 მ","120 სმ"]) {
    assert.equal(understandPlot("რიგებს შორის "+text).fields.spacing,"120",text);
  }
  const row = understandPlot("რიგებს შორის 1 მ 20 სმ, თითო მხარეს 10 სმ ვტოვებ. სიღრმე 20 სმ.");
  assert.deepEqual(row.fields,{plot:"rows",spacing:"120",margin:"10",depth:"20"});
  assert.equal(limits(mergePlot(initialPlot,row.fields))?.width,100);
  assert.equal(understandPlot("ნაკვეთის სიგანე 15 მეტრი და 50 სანტიმეტრია.").fields.span,"15.5");
  assert.equal(understandPlot("რიგებს შორის 1 მეტრი და 20 სმ სიღრმე").fields.spacing,"100");
  assert.equal(understandPlot("რიგებს შორის 1 მეტრი და თითო მხარეს 10 სმ").fields.spacing,"100");
  assert.equal(understandPlot("რიგებს შორის 1 მეტრი და 10 სმ ვტოვებ").fields.spacing,"100");
});

test("land area and years are not widths, budgets, or proof of first tillage",()=>{
  const x=understandPlot("მაქვს 1500 კვადრატული მეტრი მიწა კახეთში. რამდენიმე წელია არ დამიმუშავებია. მინდა ბოსტნის გაშენება. დაახლოებით 2000 ლარის დახარჯვა შემიძლია.");
  assert.deepEqual(x.fields,{budget:"2000"});
  assert.match(x.note,/ფართობი/);
  assert.doesNotMatch(plotHref(mergePlot(initialPlot,x.fields)),/კახეთ|1500|%E1/);
  assert.deepEqual(understandPlot("170F. 3 წელი. 1500 მ². 555 000 100.").fields,{});
  assert.equal(understandPlot("ბიუჯეტი 1,500 ₾").fields.budget,"1500");
  assert.equal(understandPlot("2 000 ლარამდე").fields.budget,"2000");
});

test("explicit open field inputs replace stale row dimensions without losing unmentioned constraints",()=>{
  const existing={...initialPlot,spacing:"100",margin:"10",budget:"1200"};
  const x = understandPlot("ღია ნაკვეთის სიგანე 18 მეტრია. სამუშაო სიგანე 1 მეტრი, სიღრმე 20 სმ. მიწა დამუშავებულია.");
  assert.deepEqual(x.fields,{plot:"open",span:"18",width:"100",depth:"20",soil:"worked"});
  assert.deepEqual(mergePlot(existing,x.fields),{...initialPlot,...x.fields,budget:"1200"});
  assert.equal(understandPlot("ნაკვეთი 18 მეტრის სიგანისაა. 20 სანტიმეტრის სიღრმეზე მინდა დამუშავება.").fields.span,"18");
  assert.equal(mergePlot(existing,{width:"80"}).spacing,"");
  assert.equal(mergePlot({...initialPlot,width:"90"},{spacing:"110"}).width,"");
});

test("unclear or conflicting instructions do not silently loosen limits",()=>{
  assert.deepEqual(understandPlot("ეს არის 400 ლარი, 500 ლარი").fields,{});
  assert.deepEqual(understandPlot("ღია ნაკვეთზე ან რიგებს შორის 90 სმ").fields,{});
  assert.equal(understandPlot("რიგებს შორის 90 სმ, სამუშაო სიგანე 60 სმ").fields.spacing,undefined);
  assert.equal(understandPlot("რიგებს შორის 90 სმ, სამუშაო სიგანე 60 სმ").fields.width,undefined);
  assert.equal(understandPlot("რიგებს შორის 90 სმ").fields.margin,undefined);
  assert.equal(understandPlot("მიწას პირველად ვამუშავებ").fields.soil,"first");
  assert.ok(!understandPlot("არ არის დამუშავებული მიწა").fields.soil);
});

test("a novice describing nine hectares gets a question about the job, not a request for units",()=>{
  for (const text of [
    "დაახლოებით 9 ჰექტარი მიწა მაქვს. 2 წელია არ დამიმუშავებია. არ ვიცი რა მჭირდება. რას მეტყვით?",
    "დაახლოებით ცხრა ჰექტარი მიწა მაქვს, ორი წელია არ დამიმუშავებია.",
    "დაახლოებით 9 ჰა. 2 წელია მიწა დაუმუშავებელია.",
  ]) {
    const x=understandPlot(text);
    assert.deepEqual(x.fields,{});
    assert.deepEqual(x.labels,["დაახლოებით 9 ჰა","2 წელია მიწა არ დამუშავებულა"]);
    assert.equal(x.context.area?.sqm,90000);
    assert.equal(x.guided,true);
    assert.equal(nextTopic(x.context),"goal");
    assert.match(x.note,/რისი გაკეთება/);
    assert.doesNotMatch(x.note,/სმ|ფასი|სიღრმე|ერთეულ/);
    assert.equal(coverageExample(x.context),undefined);
    assert.equal(plotHref(mergePlot(initialPlot,x.fields)),plotHref(initialPlot));
  }
  assert.equal(understandPlot("2 წელია მიწას ვამუშავებ").context.idleYears,undefined);
  assert.equal(understandPlot("არ ვიცი რა მჭირდება.").guided,true);
});

test("area and earlier answers inform only the relevant follow-ups",()=>{
  for (const [text,sqm] of [["9,5 ჰექტარი",95000],["90 000 მ²",90000],["1500 კვ. მ",1500],["300 კვადრატული მეტრი",300]] as const) {
    const x=understandPlot("მიწის სიგანე არ ვიცი, მაქვს "+text);
    assert.equal(x.context.area?.sqm,sqm);
    assert.deepEqual(x.fields,{});
  }
  const land=understandPlot("9 ჰა მაქვს. მინდა ბოსტნის გაშენება.").context;
  assert.equal(nextTopic(land),null);
  assert.equal(nextTopic(understandPlot("მინდა ბოსტნის გაშენება").context),"scope");
  const whole={...land,...plotAnswer("scope","მთლიანად მინდა")};
  assert.equal(nextTopic(whole),null);
  assert.match(coverageExample(whole)!,/90 კმ/);
  assert.equal(coverageExample({...whole,...plotAnswer("scope","მხოლოდ ნახევარზე")}),undefined);
  assert.equal(nextTopic({...whole,...plotAnswer("cover","ბუჩქებია")}),null);
  assert.deepEqual(plotAnswer("goal","ჯერ არ ვიცი"),{goal:"unsure"});
  assert.deepEqual(plotAnswer("goal","ბალახი უნდა გავთიბო"),{goal:"mow"});
  assert.deepEqual(plotAnswer("goal","რიგებს შორის"),{goal:"rows"});
  assert.equal(plotAnswer("goal","მოთიბვა არ მინდა"),null);
  assert.equal(plotAnswer("goal","ხვალ მოვალ"),null);
  assert.deepEqual(plotAnswer("goal","მთელ ნაკვეთზე მინდა დავთესო"),{goal:"prepare",scope:"whole"});
  assert.deepEqual(plotAnswer("goal","აქ ბალახია და ბუჩქებია"),{goal:"unsure",cover:"brush"});
  assert.equal(understandPlot("2 წელია, რაც მიწა არ დამუშავებულა").context.idleYears,2);
  assert.equal(plotAnswer("cover","ბუჩქები არ არის"),null);
  assert.equal(nextTopic(understandPlot("მთელ ნაკვეთზე სიმინდი მინდა დავთესო, 9 ჰა მაქვს").context),null);
  assert.equal(understandPlot("9 ჰა მიწა მაქვს, რიგებს შორის 120 სმ, თითო მხარეს 10 სმ").guided,false);
});

test("planting survives dictation without turning uncertain hectares into a fact",()=>{
  const c=understandPlot("1 5 ჰექტარი მაქვს მიწა, ვენახის დარგვას ვაპირებ. რა უნდა ვიყიდო?").context;
  assert.equal(c.planting,"vineyard");
  assert.equal(c.area,undefined);
  assert.equal(c.scope,undefined);
  assert.deepEqual(c.uncertainArea?.choices.map(a=>a.sqm),[50000,15000,150000]);
  assert.equal(followUp(c,"goal","ხუთი")?.area?.sqm,50000);
  assert.equal(followUp(c,"goal","1,5 ჰექტარი")?.area?.sqm,15000);
  for (const text of ["ვაზი უნდა დავრგო","ვენახი მინდა გავაშენო","ვაზის დარგვას ვაპირებ"]) {
    const plan=understandPlot("ხუთი ჰექტარი მაქვს. "+text).context;
    assert.equal(plan.planting,"vineyard");
    assert.equal(plan.area?.sqm,50000);
    assert.equal(nextTopic(plan),null);
  }
  assert.equal(understandPlot("ვენახში რიგებს შორის უნდა დავამუშავო").context.planting,undefined);
  assert.equal(understandPlot("ვენახის გაშენება არ მინდა").context.planting,undefined);
  assert.equal(understandPlot("მაქვს 15 ჰა და მინდა ვენახის გაშენება").context.area?.sqm,150000);
});

test("only a measurement prompt accepts short spoken distances",()=>{
  for (const raw of ["მეტრი და ოცი","ერთი მეტრი და ოცი სანტიმეტრი","1,2 მეტრი","ას ოცი","120 სმ"]) {
    assert.equal(rowDistance(raw,"spacing"),"120",raw);
  }
  assert.equal(rowDistance("ათი სანტიმეტრი","margin"),"10");
  assert.equal(rowDistance("ნული","margin"),"0");
  assert.equal(rowDistance("90 სანტიმეტრია.","spacing"),"90");
  for (const raw of ["0","9 ჰექტარი","ორი წელია","12 ლარი","90 ან 100","-15"]) assert.equal(rowDistance(raw,"spacing"),undefined);
  assert.deepEqual(understandPlot("9").fields,{});
});

test("grass is a cover, not a request for a mower or a measure of density",()=>{
  const land=understandPlot("დაახლოებით 9 ჰექტარი მიწა მაქვს. 2 წელია არ დამიმუშავებია. არ ვიცი რა მჭირდება. რას მეტყვით?").context;
  const unsure={...land,...followUp(land,"goal","ჯერ არ ვიცი")};
  const grass={...unsure,...followUp(unsure,"cover","ძირითადად ბალახია")};
  assert.equal(grass.goal,"unsure");
  assert.equal(grass.cover,"grass");
  assert.equal(grass.density,undefined);
  assert.equal(grass.scope,undefined);
  assert.equal(nextTopic(grass),"cut");
  const known={...grass,...followUp(grass,"density","მიწა თითქმის არ ჩანს")};
  assert.equal(known.density,"dense");
  assert.equal(nextTopic(known),"cut");
  assert.equal(known.area?.label,"დაახლოებით 9 ჰა");
  const mow={...known,...followUp(known,"goal","მხოლოდ მოთიბვა მინდა")};
  assert.equal(nextTopic(mow),"cut");
  assert.equal(mow.idleYears,2);
  assert.equal(mow.density,"dense");
  const all={...mow,...followUp(mow,"scope","მთელ ნაკვეთზე")};
  assert.equal(nextTopic(all),null);
  assert.match(coverageExample(all)!,/გათიბავ.*90 კმ/);
  const part={...mow,...followUp(mow,"scope","მხოლოდ ნაწილს, 2 ჰექტარს")};
  assert.equal(part.area?.sqm,90000);
  assert.equal(coverageExample(part),undefined);
});

test("recognize density once whether supplied in the description or a reply",()=>{
  const start=understandPlot("9 ჰა მიწა მაქვს. ორი წელია არ დამიმუშავებია. ბალახი ძალიან ხშირია.").context;
  assert.equal(start.density,"dense");
  assert.equal(nextTopic({...start,goal:"unsure"}),"cut");
  for (const [raw,density] of [["ხშირი ბალახია","dense"],["ბალახი მეჩხერია","sparse"],["ადგილ-ადგილ ხშირი ბალახია","mixed"]] as const) {
    const c=followUp({goal:"unsure"},"cover",raw)!;
    assert.equal(c.density,density);
    assert.equal(nextTopic({...c,goal:"unsure"}),"cut");
  }
  assert.equal(plotAnswer("density","კარგად ჩანს")?.density,"sparse");
  assert.equal(plotAnswer("density","თითქმის არ ჩანს.")?.density,"dense");
  assert.equal(plotAnswer("density","ზუსტად არ ვიცი")?.density,"unknown");
  assert.equal(plotAnswer("density","ბალახი ხშირი არ არის"),null);
  assert.equal(plotAnswer("density","ძირითადად ბალახია"),null);
  assert.equal(understandPlot("ბალახი მაღალია").context.density,undefined);
  assert.equal(understandPlot("9 ჰა. მიწა ორი წელია არ დამიმუშავებია.").context.density,undefined);
});
