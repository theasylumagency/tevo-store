import { test } from "node:test";
import assert from "node:assert/strict";
import { mergePlot, understandPlot } from "../src/presentations/agrotrade/plot-dictation";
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
