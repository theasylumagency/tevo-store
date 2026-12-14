import { getStorefrontPresentation } from "@/config/presentation";
import { readPublication } from "@/lib/catalog/published";
import { getAvailableMedia } from "@/lib/media";
import { equipmentResult } from "@/lib/decisions/mega-panel";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const headers = { "Cache-Control": "no-store" };
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) return Response.json({ error: "invalid" }, { status: 400, headers });
  const [catalog,media]=await Promise.all([readPublication(),getAvailableMedia()]);
  const result = equipmentResult(catalog, id, new Set(media), getStorefrontPresentation()==="agrotrade");
  return result ? Response.json(result, { headers }) : Response.json({ error: "not_found" }, { status: 404, headers });
}
