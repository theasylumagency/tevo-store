import { receiveKhidiWebhook } from "@/lib/khidi/webhook";

export async function POST(req: Request) {
  try { return await receiveKhidiWebhook(req); }
  catch {
    console.error("Khidi webhook receipt unavailable");
    return new Response(null, { status: 503 });
  }
}
