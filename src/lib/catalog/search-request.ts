import "server-only";
import { tooManyAttempts, recordFailure } from "../auth/rate-limit";

export function sameStore(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return (!site || site === "same-origin") && (origin
    ? origin === new URL(process.env.PUBLIC_BASE_URL || request.url).origin : site === "same-origin");
}
export function withinLimit(name: string, maximum: number, duration = 60000) {
  if (tooManyAttempts(name, maximum, duration)) return false;
  recordFailure(name, duration);
  return true;
}
export async function readBounded(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return new Blob(chunks);
      length += chunk.value.length;
      if (length > limit) { await reader.cancel(); return null; }
      chunks.push(Uint8Array.from(chunk.value));
    }
  } finally { reader.releaseLock(); }
}
