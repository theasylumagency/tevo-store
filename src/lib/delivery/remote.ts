import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getStore } from "@/config/store";
import type { Tx } from "@/lib/catalog/lock";
import { getDb, schema } from "@/db";
import { unseal } from "@/lib/khidi/credentials";
import type { DeliveryTariff } from "./tariff";

export async function deliveryResource(query: URLSearchParams, expectedStore?: string, tx?:Tx, command?:Record<string,unknown>) {
  const db = tx ?? await getDb();
  const storeId = getStore().id;
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || !/^[a-z0-9-]{2,64}$/.test(active.storeKey) || (expectedStore && active.storeKey !== expectedStore)) return null;
  const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
  const url = "https://api.khidi.app/api/v1/storefront/" + active.storeKey + "/showcase" + (query.size?"?"+query:"");
  const response = await fetch(url, { method: command ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, ...(command ? {"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()} : {}) },
    body:command ? JSON.stringify(command) : undefined,cache:"no-store",
    redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Delivery service unavailable: " + response.status);
  return response.json() as Promise<unknown>;
}

const amount = z.number().int().min(0).max(2147483647);
const policy = z.object({ revision: z.number().int().positive(), thresholdMinor: amount, feeMinor: amount, pickupPoints:z.array(z.object({id:z.uuid(),name:z.string(),address:z.string(),hours:z.string()})) });
export async function currentTariff(tx?:Tx): Promise<DeliveryTariff | null> {
  try {
    const result = await deliveryResource(new URLSearchParams({delivery:"tariff"}),undefined,tx);
    return result === null ? null : policy.parse(result);
  } catch {
    return null;
  }
}

export async function contactGrant(token:string) {
  const db=await getDb(),storeId=getStore().id;
  const [row]=await db.select({active:schema.khidiConnections.active}).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId,storeId));
  const active=row?.active;
  if(!active || !/^[a-z0-9-]{2,64}$/.test(active.storeKey)) throw new Error("Unpaired store");
  const bearer=unseal(active.sealedBearer,storeId,active.id+":bearer");
  const res=await fetch("https://api.khidi.app/api/v1/storefront/"+active.storeKey+"/showcase",{method:"POST",redirect:"error",cache:"no-store",
    headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
    body:JSON.stringify({action:"driver_contact",token}),signal:AbortSignal.timeout(5000)});
  if(!res.ok) throw new Error("Expired grant");
  return {data:await res.json() as unknown,store:active.storeKey};
}
