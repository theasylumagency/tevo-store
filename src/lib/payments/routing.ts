import "server-only";
import { cache } from "react";
import { z } from "zod";
import { getStore } from "@/config/store";
import { deliveryResource } from "@/lib/delivery/remote";
import { bankOptions, paymentsMode, providerFor } from "./providers";
import { flittMerchant } from "./flitt";
import type { PaymentProvider, WalletKind } from "./types";

const bank = z.enum(["bog","tbc","off"]);
const routing = z.object({revision:z.number().int().nonnegative(), card:z.enum(["auto","bog","tbc","off"]),
  applePay:bank, googlePay:bank, bogInstallment:z.boolean(), tbcInstallment:z.boolean()});
export type Routing = z.infer<typeof routing>;
const initial:Routing = {revision:0,card:"auto",applePay:"bog",googlePay:"bog",bogInstallment:true,tbcInstallment:true};
const unavailable:Routing = {...initial,card:"off",applePay:"off",googlePay:"off",bogInstallment:false,tbcInstallment:false};

export async function readRouting():Promise<Routing> {
  try {
    const raw = await deliveryResource(new URLSearchParams({payments:"routing"}));
    return raw === null ? initial : routing.parse(raw);
  } catch { return unavailable; }
}
function options(method:"card"|"installment", store:string) {
  const list = bankOptions(method,store);
  if (list.length) return list;
  const one = providerFor(method,store);
  return one ? [one] : [];
}
export function bankName(id:string) {
  if (id === "mock") return "mock";
  return id.startsWith("bog") ? "bog" : "tbc";
}
export function resolveRouting(policy:Routing, store:string) {
  const suffix = store.toUpperCase();
  const cards = options("card",store);
  const card = cards.find(p => policy.card === "auto" || bankName(p.id) === policy.card);
  const installments = options("installment",store).filter(p => {
    const name = bankName(p.id);
    return name === "bog" ? policy.bogInstallment : name === "tbc" ? policy.tbcInstallment : policy.bogInstallment || policy.tbcInstallment;
  });
  function wallet(kind:WalletKind) {
    const name = policy[kind];
    const provider = cards.find(p => bankName(p.id) === name);
    if (!provider || (provider.id !== "bog" && provider.id !== "tbc" && provider.id !== "flitt-sandbox")) return null;
    const flag = (name === "bog" ? "BOG_" : "FLITT_") + (kind === "applePay" ? "APPLE_PAY_" : "GOOGLE_PAY_") + suffix;
    if (process.env[flag] !== "1") return null;
    const identifier = name === "tbc" ? flittMerchant(store,provider.id === "tbc")?.id.toString() :
      process.env[(kind === "applePay" ? "APPLE_PAY_MERCHANT_ID_" : "GOOGLE_PAY_MERCHANT_ID_") + suffix];
    return identifier ? {provider, config:{bank:name as "bog"|"tbc", identifier, sandbox:provider.id === "flitt-sandbox",
      appleMerchantId:kind === "applePay" ? process.env["APPLE_PAY_MERCHANT_ID_" + suffix] : undefined}} : null;
  }
  return {card, installments, applePay:wallet("applePay"), googlePay:wallet("googlePay")};
}
export const checkoutRouting = cache(async () => {
  const store = getStore();
  const routes = resolveRouting(paymentsMode() === "off" ? unavailable : await readRouting(),store.id);
  const methods = store.paymentMethods.filter(m => m === "cash" || (m === "card" ? routes.card : routes.installments.length));
  return {...routes, methods};
});

export function selectCheckoutProvider(routes:ReturnType<typeof resolveRouting>, method:"card"|"installment", choice?:string, wallet?:WalletKind):PaymentProvider | null {
  if (wallet) return method === "card" && !choice ? routes[wallet]?.provider ?? null : null;
  if (method === "card") return !choice || choice === routes.card?.id ? routes.card ?? null : null;
  return (choice ? routes.installments.find(p => p.id === choice) : routes.installments[0]) ?? null;
}
