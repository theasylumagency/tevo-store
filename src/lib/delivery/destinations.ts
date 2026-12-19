import "server-only";
import { z } from "zod";
import { GEORGIA_REGIONS } from "@/config/store";
import type { Tx } from "@/lib/catalog/lock";
import { boundTariff, deliveryBinding, requestDelivery, type DeliveryBinding } from "./remote";
import type { DeliveryTariff, Destination } from "./tariff";

const text = z.string().trim().min(1).max(120);
export const destinationId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
export const postalCode = z.string().regex(/^\d{4}$/);
const destination = z.object({
  id:destinationId, name:text, area:text, region:z.enum(GEORGIA_REGIONS), kind:text,
  unit:text.optional(), zone:z.enum(["near","standard","difficult"]),
  codes:z.array(postalCode).max(1000).optional(),
});
const directory = z.object({
  revision:z.number().int().positive(), destinations:z.array(destination).min(1).max(10000),
});

async function load(binding:DeliveryBinding, revision:number) {
  const data = directory.parse(await requestDelivery(binding, new URLSearchParams({
    delivery:"destinations", revision:String(revision),
  })));
  if (data.revision !== revision) throw new Error("Stale delivery directory");
  const labels = new Set<string>();
  const byId = new Map<string,Destination>();
  const knownCodes = new Set<string>();
  for (const entry of data.destinations) {
    const label = JSON.stringify([entry.region, entry.area, entry.kind, entry.unit, entry.name]);
    if (byId.has(entry.id) || labels.has(label)) throw new Error("Ambiguous delivery directory");
    byId.set(entry.id,entry);
    labels.add(label);
    entry.codes?.forEach(c => knownCodes.add(c));
  }
  return { data, byId, knownCodes };
}

// Only the public immutable directory is reused. Each quote rechecks the active tariff.
// A replacement pairing, publication or catalog invalidates the single-entry cache.
let cached: {key:string; pending:ReturnType<typeof load>} | undefined;
async function rows(binding:DeliveryBinding, tariff:DeliveryTariff) {
  const key = JSON.stringify([binding.storeId,binding.active.id,binding.active.storeKey,
    tariff.revision,tariff.zonal?.catalogVersion]);
  if (cached?.key === key) return cached.pending;
  const pending = load(binding,tariff.revision);
  cached = {key,pending};
  try { return await pending; }
  catch (error) {
    if (cached?.pending === pending) cached = undefined;
    throw error;
  }
}

export async function activeDirectory(revision:number) {
  const binding = await deliveryBinding();
  if (!binding) return null;
  const tariff = await boundTariff(binding);
  if (!tariff.zonal || tariff.revision !== revision) return null;
  return (await rows(binding,tariff)).data;
}

type Selection = {
  deliveryMethod:"pickup"|"delivery";
  destinationId?:string;
  postalCode?:string;
  city?:string|null;
  region?:string|null;
  displayedTariffRevision?:number;
};

/** Used for buyer checkout and staff offers, even when delivery happens to be free. */
export async function resolveTariff(tx:Tx, input:Selection):Promise<
  {tariff:DeliveryTariff|null} | {error:"cart_changed"|"delivery_unconfirmed"}
> {
  try {
    const binding = await deliveryBinding(tx,true);
    const tariff = binding ? await boundTariff(binding) : null;
    if (!tariff) return input.deliveryMethod === "pickup" && !input.destinationId && !input.postalCode
      ? {tariff:null} : {error:"delivery_unconfirmed"};
    if (input.displayedTariffRevision !== undefined && input.displayedTariffRevision !== tariff.revision)
      return {error:"cart_changed"};
    if (!tariff.zonal || input.deliveryMethod === "pickup") {
      return input.destinationId || input.postalCode ? {error:"cart_changed"} : {tariff};
    }
    if (!binding || input.displayedTariffRevision !== tariff.revision || !input.destinationId)
      return {error:"cart_changed"};
    const records = await rows(binding,tariff);
    const entry = records.byId.get(input.destinationId);
    if (!entry || input.region !== entry.region || input.city !== entry.name) return {error:"cart_changed"};
    // Codes narrow the search. They are not a complete registry and never select the price.
    const {codes,...selected} = entry;
    const code = input.postalCode;
    if (code && (!postalCode.safeParse(code).success || (records.knownCodes.has(code) && !codes?.includes(code))))
      return {error:"cart_changed"};
    return {tariff:{...tariff, destination:{...selected,...(code ? {postalCode:code} : {})}}};
  } catch {
    return {error:"delivery_unconfirmed"};
  }
}
