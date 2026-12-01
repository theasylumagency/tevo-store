import { revalidateTag } from "next/cache";
import { hasBearer } from "@/lib/auth/bearer";
import { drainKhidiWebhooks } from "@/lib/khidi/webhook";

export async function POST(req: Request) {
  if (!hasBearer(req, "CRON_TOKEN")) return new Response(null, { status: 401 });
  try {
    const processed = await drainKhidiWebhooks(() => revalidateTag("catalog", { expire: 0 }));
    return Response.json({ processed });
  } catch {
    console.error("Khidi webhook refresh unavailable; pending receipts retained");
    return new Response(null, { status: 503 });
  }
}
