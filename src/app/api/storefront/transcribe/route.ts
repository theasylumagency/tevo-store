import { getStorefrontPresentation } from "@/config/presentation";
import { storeSpeech, transcribeGeorgian } from "@/lib/catalog/store-speech";
import { MAX_QUERY } from "@/lib/catalog/search-intent";
import { readBounded, sameStore, withinLimit } from "@/lib/catalog/search-request";
import { TRANSCRIPTION_PROMPT, transcriptionKeywords } from "@/lib/catalog/transcription-context";
import { getIndex } from "@/lib/catalog";

const formats: Record<string,string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg" };

async function openAI(file: Blob, filename: string, key: string, signal: AbortSignal) {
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
  form.set("file", file, filename);
  return fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST",
    headers: { Authorization: "Bearer " + key }, body: form, signal, cache: "no-store" });
}

export async function POST(req: Request) {
  if (!sameStore(req)) return new Response(null, { status: 403 });
  const mime = req.headers.get("content-type")?.split(";")[0] ?? "";
  if (!Object.hasOwn(formats, mime)) return new Response(null, { status: 415 });
  const speech = storeSpeech();
  const plot = req.headers.get("x-voice-purpose")==="plot";
  if (plot && getStorefrontPresentation() !== "agrotrade") return new Response(null,{status:400});
  const key = process.env.RODO_OPENAI_API_KEY;
  if (speech ? !speech.configured : !key) return new Response(null, {status:503});
  if (!withinLimit("voice-search", 30) || !withinLimit("voice-search-day", 1000, 86400000)) return new Response(null, { status: 429 });
  try {
    const bytes = await readBounded(req, plot ? 960 * 1024 : 512 * 1024);
    if (!bytes?.size) return new Response(null, { status: 413 });
    const file = new Blob([bytes], {type:mime});
    const filename = (plot ? "plot." : "search.") + formats[mime];
    const signal = AbortSignal.any([req.signal,AbortSignal.timeout(plot ? 30000 : 17000)]);
    const response = await (speech
      ? transcribeGeorgian(file,filename,speech.model!,signal)
      : openAI(file,filename,key!,signal));
    if (!response.ok) return new Response(null, { status: response.status===429 ? 429 : 502 });
    const { text } = await response.json();
    if (typeof text !== "string" || !text.trim()) return new Response(null, { status: 422 });
    if (plot && text.trim().length>1600) return new Response(null,{status:413});
    return Response.json({ text: plot ? text.trim() : text.trim().slice(0, MAX_QUERY) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return new Response(null, { status: 503 }); }
}
