import { DECISION_TASKS } from "@/lib/decisions/tasks";
import { canAskModel, isIntent, knownIntent, MAX_QUERY } from "@/lib/catalog/search-intent";
import { sameStore, withinLimit, readBounded } from "@/lib/catalog/search-request";
import { scrubPhrase } from "@/lib/analytics/search-sample";

export async function POST(req: Request) {
  if (!sameStore(req)) return new Response(null, { status: 403 });
  const none = () => Response.json({ meaning: null });
  const key = process.env.RODO_OPENAI_API_KEY;
  if (!key || !withinLimit("search-intent-request", 250)) return none();
  try {
    const body = await readBounded(req, 2048);
    if (!body) return none();
    const query = await body.text();
    if (query.length > MAX_QUERY || !canAskModel(query) || knownIntent(query)) return none();
    if (!withinLimit("search-intent-paid", 30) || !withinLimit("search-intent-day", 1500, 86400000)) return none();
    const allowed = [...DECISION_TASKS.map(t => t.id), "unknown"];
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", signal: AbortSignal.timeout(3000), cache: "no-store",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.RODO_SEARCH_MODEL || "gpt-5.4-nano", store: false,
        instructions: "Classify the Georgian shopper's requested work. Return unknown for unclear or unrelated requests, unsupported constraints, advice about reliability, negation or multiple tasks. Owning a machine does not mean shopping for it. Never recommend products. Allowed tasks: " + DECISION_TASKS.map(t => t.id + "=" + t.title).join(", "),
        input: scrubPhrase(query), max_output_tokens: 80,
        text: { format: { type: "json_schema", name: "search_task", strict: true, schema: { type: "object",
          properties: { task: { type: "string", enum: allowed } }, required: ["task"], additionalProperties: false } } } }),
    });
    if (!response.ok) return none();
    const data = await response.json();
    if (data.status !== "completed") return none();
    const message = data.output?.find((item: {type: string}) => item.type === "message");
    const value = JSON.parse(message?.content?.find((c: {type: string}) => c.type === "output_text")?.text ?? "{}").task;
    return Response.json({ meaning: isIntent(value) && allowed.includes(value) ? value : null });
  } catch { return none(); }
}
