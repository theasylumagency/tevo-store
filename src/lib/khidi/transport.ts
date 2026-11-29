import "server-only";
import { z } from "zod";
import type { PairingManifest } from "./types";

const endpoint = "https://api.khidi.app/api/v1/storefront/pairing";
const statusSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("APPROVED"), store: z.string().regex(/^[a-z0-9-]{2,64}$/) }),
  z.object({ state: z.literal("PENDING") }), z.object({ state: z.literal("REJECTED") }),
  z.object({ state: z.literal("DISCONNECTED") }),
]);
export type HubStatus = z.infer<typeof statusSchema>;
export interface PairingTransport {
  claim(bearer: string, id: string, code: string, manifest: PairingManifest): Promise<"PENDING" | "INVALID">;
  status(bearer: string): Promise<HubStatus | null>;
}

async function request(bearer: string, init: RequestInit) {
  return fetch(endpoint, { ...init, headers: { ...init.headers, Authorization: "Bearer " + bearer },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
}

export const hub: PairingTransport = {
  async claim(bearer, id, code, manifest) {
    const res = await request(bearer, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": id },
      body: JSON.stringify({ code, manifest }) });
    const data = await res.json();
    if (res.status === 202 && data?.state === "PENDING") return "PENDING";
    if ((res.status === 401 && data?.error === "UNAUTHORIZED") || (res.status === 400 && data?.error === "VALIDATION_ERROR")) return "INVALID";
    throw new Error("Pairing temporarily unavailable");
  },
  async status(bearer) {
    const res = await request(bearer, { method: "GET" });
    const data = await res.json();
    if (res.status === 401 && data?.error === "UNAUTHORIZED") return null;
    if (!res.ok) throw new Error("Pairing status unavailable");
    return statusSchema.parse(data);
  },
};
