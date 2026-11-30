import { createHash } from "node:crypto";
import { isAdmin } from "@/lib/auth/admin";
import { getStore } from "@/config/store";
import { searchReport } from "@/lib/analytics/search-report";

export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response(null,{status:403});
  const params = new URL(req.url).searchParams;
  const days = params.get("days") === "7" ? 7 : 30;
  const mode = params.get("mode");
  const review = mode === "review" || (mode !== "public" && getStore().showReview);
  const { recent } = await searchReport(days,review);
  const cases = recent.map(s => ({
    phrase:s.phrase, scope:s.context,
    split: createHash("sha256").update(s.phrase.toLowerCase().trim()).digest()[0] % 5 === 0 ? "holdout" : "development",
    observed:s.method, shown:s.shown, reformulation:s.reformulation, feedback:s.feedback,
    expected:null,
  }));
  return Response.json(cases,{headers:{"Content-Disposition":"attachment; filename=search-calibration.json","Cache-Control":"private, no-store"}});
}
