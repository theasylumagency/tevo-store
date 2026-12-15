import { getStorefrontPresentation } from "@/config/presentation";
import { getIndex } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { illustrate, visualAnswer } from "@/presentations/rodo/valiko/pointing";
import type { Answer } from "@/presentations/rodo/valiko/visit";
import { readBounded, sameStore, withinLimit } from "@/lib/catalog/search-request";
import { checkAnswer, localAnswer, modelBody, prepareAdvice, requestData } from "@/presentations/rodo/valiko/advice";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const error = (status: number) => new Response(null, { status, headers });
export async function POST(req: Request) {
  if (getStorefrontPresentation() !== "rodo") return error(404);
  if (!sameStore(req)) return error(403);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return error(415);
  if (!withinLimit("valiko-requests", 180)) return error(429);
  const raw = await readBounded(req, 16384);
  if (!raw) return error(413);
  const parsed = requestData.safeParse(await raw.text().then(s => JSON.parse(s)).catch(() => null));
  if (!parsed.success) return error(400);
  const { catalog } = await getIndex();
  const ctx = prepareAdvice(parsed.data, catalog);
  if (!ctx) return error(404);
  const media = new Set<string>(ctx.current.length ? [] : await getAvailableMedia().catch(() => []));
  const respond = (answer: Answer) => Response.json(illustrate(answer, ctx, catalog, media), { headers });
  const visual = visualAnswer(ctx, catalog, media);
  if (visual) return respond(visual);
  const fallback = () => respond(localAnswer(ctx, catalog));
  const key = process.env.RODO_OPENAI_API_KEY?.trim();
  const model = process.env.RODO_VALIKO_MODEL?.trim() || "gpt-6.2-sol";
  if (!key || model === "off" || !withinLimit("valiko-paid", 30) || !withinLimit("valiko-day", 600, 86400000)) return fallback();
  try {
    const body = modelBody(ctx, model);
    if (body.input.length > 10500) return fallback();
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", cache: "no-store", signal: AbortSignal.any([req.signal, AbortSignal.timeout(18000)]),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      console.warn("valiko: provider status", response.status);
      return fallback();
    }
    const data = await response.json();
    const message = data.output?.find((m: { type: string }) => m.type === "message");
    const text = message?.content?.find((c: { type: string }) => c.type === "output_text")?.text;
    const reply = data.status === "completed" && text ? checkAnswer(ctx, JSON.parse(text)) : null;
    // Aggregate billing data only. No shopper text, product IDs or transcripts.
    console.info("valiko: usage", { model, input: data.usage?.input_tokens, output: data.usage?.output_tokens,
      cached: data.usage?.input_tokens_details?.cached_tokens, accepted: Boolean(reply) });
    return reply ? respond(reply) : fallback();
  } catch { return fallback(); }
}
