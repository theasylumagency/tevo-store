import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

function key(storeId: string) {
  const secret = process.env.KHIDI_PAIRING_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("Missing store encryption secret");
  return Buffer.from(hkdfSync("sha256", secret, "khidi-pairing-v1", storeId, 32));
}
export function seal(value: string, storeId: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(storeId), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(part => part.toString("base64url")).join(".");
}
export function unseal(value: string, storeId: string, context: string) {
  const [iv, tag, data] = value.split(".").map(part => Buffer.from(part, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", key(storeId), iv);
  cipher.setAAD(Buffer.from(context)); cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8");
}
