import { MAX_QUERY } from "@/lib/catalog/search-intent";
import { readBounded, sameStore, withinLimit } from "@/lib/catalog/search-request";
import { TRANSCRIPTION_PROMPT, transcriptionKeywords } from "@/lib/catalog/transcription-context";
import { getIndex } from "@/lib/catalog";

const formats: Record<string,string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg" };

export async function POST(req: Request) {
  if (!sameStore(req)) return new Response(null, { status: 403 });
  const mime = req.headers.get("content-type")?.split(";")[0] ?? "";
  if (!Object.hasOwn(formats, mime)) return new Response(null, { status: 415 });
  const key = process.env.RODO_OPENAI_API_KEY;
  if (!key) return new Response(null, { status: 503 });
  if (!withinLimit("voice-search", 30) || !withinLimit("voice-search-day", 1000, 86400000)) return new Response(null, { status: 429 });
  try {
    const bytes = await readBounded(req, 512 * 1024);
    if (!bytes?.size) return new Response(null, { status: 413 });
    const form = new FormData();
    const model = process.env.RODO_TRANSCRIPTION_MODEL || "gpt-transcribe";
    form.set("model", model);
    // Catalog vocabulary helps the model hear „Hiromiki“ instead of „ჰირომიკო“. A missing catalog never blocks dictation.
    const keywords = await getIndex().then(({ catalog, visible }) => transcriptionKeywords(catalog, visible), () => []);
    if (model === "gpt-transcribe") {
      form.append("languages[]", "ka");
      form.set("prompt", TRANSCRIPTION_PROMPT);
      keywords.forEach(keyword => form.append("keywords[]", keyword));
    } else {
      form.set("language", "ka");
      // Older models take vocabulary only through the prompt.
      form.set("prompt", TRANSCRIPTION_PROMPT + (keywords.length ? " " + keywords.join(", ") : ""));
    }
    form.set("file", new Blob([bytes], { type: mime }), "search." + formats[mime]);
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST",
      headers: { Authorization: "Bearer " + key }, body: form, signal: AbortSignal.timeout(17000), cache: "no-store" });
    if (!response.ok) return new Response(null, { status: 502 });
    const { text } = await response.json();
    if (typeof text !== "string" || !text.trim()) return new Response(null, { status: 422 });
    return Response.json({ text: text.trim().slice(0, MAX_QUERY) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return new Response(null, { status: 503 }); }
}
