import "server-only";
import { getStorefrontPresentation } from "@/config/presentation";

/** The storefront chooses its speech service. Never switch providers on a failed request. */
export function storeSpeech() {
  const presentation = getStorefrontPresentation();
  if (presentation !== "rodo" && presentation !== "agrotrade") return null;
  const model = process.env.ELEVENLABS_STT_MODEL?.trim() || "scribe_v3";
  return {
    provider:"elevenlabs",
    model: model==="scribe_v3" || model==="scribe_v2" ? model : null,
    configured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()) && (model==="scribe_v3" || model==="scribe_v2"),
  };
}

export function transcribeGeorgian(file: Blob, filename: string, model: string, signal: AbortSignal) {
  const form = new FormData();
  form.set("model_id", model);
  form.set("language_code", "kat");
  if (model==="scribe_v3") form.set("numbers_format", "digits");
  form.set("tag_audio_events","false");
  form.set("timestamps_granularity","none");
  form.set("diarize","false");
  form.set("file",file,filename);
  return fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method:"POST", headers:{"xi-api-key":process.env.ELEVENLABS_API_KEY!.trim()}, body:form,
    signal, redirect:"error", cache:"no-store",
  });
}
