import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Catalog } from "../src/lib/catalog/types";
import { createSearchIndex, searchCatalog } from "../src/lib/catalog/search";

const [file, split] = process.argv.slice(2);
if (!file || (split && !["development","holdout"].includes(split))) throw Error("Usage: npm run search:replay -- file.json [development|holdout]");
const cases = z.array(z.object({ phrase:z.string(), scope:z.array(z.string()).default([]),
  split:z.enum(["development","holdout"]), expected:z.string().nullable() })).parse(JSON.parse(readFileSync(file,"utf8")));
const catalog = JSON.parse(readFileSync(process.env.CATALOG_PATH || "data/catalog.json","utf8")) as Catalog;
const index = createSearchIndex(catalog);
let evaluated = 0, failed = 0;
for (const row of cases) {
  if (row.expected === null || (split && row.split !== split)) continue;
  const r = searchCatalog(index,row.phrase,{scope:row.scope});
  const actual = r.namedType ? "named-type" : r.recognized ? "recognized" : r.intent ?? (r.correction ? "corrected" : r.total ? "direct" : "empty");
  evaluated++;
  if (actual !== row.expected) {
    failed++; console.log(JSON.stringify({phrase:row.phrase, expected:row.expected, actual}));
  }
}
console.log(JSON.stringify({evaluated, failed, passed:evaluated-failed}));
process.exitCode = !evaluated ? 2 : failed ? 1 : 0;
