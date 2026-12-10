import { connection } from "next/server";
import { getStore } from "@/config/store";

/** Apple validates the merchant's exact domain-specific association bytes over HTTPS. */
export async function GET() {
  await connection();
  const encoded = process.env["APPLE_DOMAIN_ASSOCIATION_BASE64_" + getStore().id.toUpperCase()];
  if (!encoded || encoded.length > 240000 || !/^[A-Za-z0-9+/]+=*$/.test(encoded)) return new Response(null,{status:404});
  return new Response(Buffer.from(encoded,"base64"),{headers:{"Content-Type":"application/octet-stream","Cache-Control":"no-store"}});
}
