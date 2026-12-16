import { manageProductAlert, requestProductAlert } from "@/lib/messaging/alerts";
import { siteUrl } from "@/lib/site";
import { tooManyAttempts, recordFailure } from "@/lib/auth/rate-limit";
import { getStore } from "@/config/store";
import { z } from "zod";

const input = z.union([
  z.strictObject({
    action: z.literal("request"), productId: z.string().max(80),
    kind: z.enum(["stock","price"]), phone: z.string().max(28),
    consent: z.literal(true), threshold: z.number().int().nonnegative(),
  }),
  z.strictObject({ action: z.enum(["view","confirm","cancel"]), token: z.string().regex(/^[\w-]{32}$/) }),
]);

export async function POST(request: Request) {
  const h = request.headers;
  if (h.get("origin") !== siteUrl() || !h.get("content-type")?.startsWith("application/json") ||
      Number(h.get("content-length")) > 1024) return new Response(null,{status:403});
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "local").trim();
  const key = "product-alert:" + getStore().id + ":" + ip;
  if (tooManyAttempts(key,60)) return new Response(null,{status:429});
  recordFailure(key);
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success) return new Response(null,{status:400});
  try {
    if (data.data.action === "request") {
      await requestProductAlert({ ...data.data, ip });
      return Response.json({ received: true });
    }
    return Response.json(await manageProductAlert(data.data.token, data.data.action),
      { headers: { "Cache-Control":"private, no-store" } });
  } catch {
    return new Response(null,{status:503});
  }
}
