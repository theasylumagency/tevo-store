import { revalidateTag } from "next/cache";
import { hasBearer } from "@/lib/auth/bearer";
import { drainKhidiWebhooks } from "@/lib/khidi/webhook";

let retryAfter = 0;
let delay = 3_000;
export async function POST(req: Request) {
  if (!hasBearer(req, "CRON_TOKEN")) return new Response(null, { status: 401 });
  if (Date.now() < retryAfter) return Response.json({ deferred: true });
  try {
    const processed = await drainKhidiWebhooks(() => revalidateTag("catalog", { expire: 0 }));
    retryAfter = 0;
    delay = 3_000;
    return Response.json({ processed });
  } catch {
    retryAfter = Date.now() + delay;
    delay = Math.min(60_000, delay * 2);
    console.error("Khidi webhook refresh unavailable; pending receipts retained");
    return new Response(null, { status: 503 });
  }
}
