import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getStore } from "@/config/store";
import { activeStaff, hasStaff, type CatalogRole, type Identity } from "./staff";

const TTL_SECONDS = 60 * 60 * 12;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (16+ chars)");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}


export function loginRole(input: string): CatalogRole | null {
  function matches(expected: string | undefined) {
    return !!expected && expected !== "change-me" && safeEqual(
      createHmac("sha256", "pw").update(input).digest("hex"),
      createHmac("sha256", "pw").update(expected).digest("hex"));
  }
  if (matches(process.env.ADMIN_PASSWORD)) return "admin";
  if (matches(process.env.CATALOG_EDITOR_PASSWORD)) return "editor";
  return null;
}

export function makeSession(role: CatalogRole, person?: Identity) {
  const identity = person?.id ? [person.id, person.version] : [role];
  const payload = [getStore().id, ...identity, Math.floor(Date.now() / 1000) + TTL_SECONDS].join(".");
  return { value: payload + "." + sign(payload), maxAge: TTL_SECONDS };
}

export async function verifySession(value?: string): Promise<Identity | null> {
  if (!value) return null;
  const fields = value.split(".");
  const sig = fields.pop(), expiry = fields.pop();
  if (!sig || !expiry || !/^\d+$/.test(expiry) || Number(expiry) <= Date.now() / 1000 ||
      fields[0] !== getStore().id || !safeEqual(sig, sign([...fields, expiry].join(".")))) return null;
  const [, subject, version] = fields;
  if (fields.length === 3) return activeStaff(subject, Number(version));
  if (fields.length === 2 && (subject === "admin" || subject === "editor") && !await hasStaff())
    return { role: subject, label: subject };
  return null;
}
