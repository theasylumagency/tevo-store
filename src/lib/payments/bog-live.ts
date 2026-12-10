import "server-only";
import { purchaseUnits, receiptState, signedCallback, uuid } from "./bog-sandbox";
import type { CreatePaymentInput, CreatePaymentResult, PaymentOutcome } from "./types";

const api = "https://api.bog.ge/payments/v1";
const verificationKey = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu4RUyAw3+CdkS3ZNILQh
zHI9Hemo+vKB9U2BSabppkKjzjjkf+0Sm76hSMiu/HFtYhqWOESryoCDJoqffY0Q
1VNt25aTxbj068QNUtnxQ7KQVLA+pG0smf+EBWlS1vBEAFbIas9d8c9b9sSEkTrr
TYQ90WIM8bGB6S/KLVoT1a7SnzabjoLc5Qf/SLDG5fu8dH8zckyeYKdRKSBJKvhx
tcBuHV4f7qsynQT+f2UYbESX/TLHwT5qFWZDHZ0YUOUIvb8n7JujVSGZO9/+ll/g
4ZIWhC1MlJgPObDwRkRd8NFOopgxMcMsDIZIoLbWKhHVq67hdbwpAq9K9WMmEhPn
PwIDAQAB
-----END PUBLIC KEY-----`;

export function bogCredentials(store: string) {
  const id = process.env["BOG_CLIENT_ID_" + store.toUpperCase()];
  const secret = process.env["BOG_CLIENT_SECRET_" + store.toUpperCase()];
  return id && secret ? { id, secret } : null;
}
async function json(url:string, init:RequestInit) {
  const response = await fetch(url, {...init, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(9000)});
  if (!response.ok) throw new Error("BOG HTTP " + response.status);
  return response.json();
}
async function call(store:string, path:string, body?:unknown, key?:string) {
  const credentials = bogCredentials(store);
  if (!credentials || process.env.PAYMENTS_MODE !== "live") throw new Error("BOG unavailable");
  const basic = Buffer.from(credentials.id + ":" + credentials.secret).toString("base64");
  const token = await json("https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token", {
    method:"POST", headers:{Authorization:"Basic " + basic}, body:new URLSearchParams({grant_type:"client_credentials"})
  });
  if (typeof token.access_token !== "string" || !token.access_token) throw new Error("Missing BOG authorization");
  return json(api + path, {method:body ? "POST" : "GET", headers:{Authorization:"Bearer " + token.access_token,
    "Content-Type":"application/json", "Accept-Language":"ka", ...(key ? {"Idempotency-Key":key} : {})}, body:body ? JSON.stringify(body) : undefined});
}

export async function openBog(input:CreatePaymentInput):Promise<CreatePaymentResult> {
  const {wallet, loan} = input;
  if (input.method === "installment" && !loan) throw new Error("Missing installment terms");
  const method = wallet?.kind === "applePay" ? "apple_pay" : wallet?.kind === "googlePay" ? "google_pay" : loan ? "bog_loan" : "card";
  const config = method === "apple_pay" ? {apple_pay:{external:true}} : method === "google_pay" ?
    {google_pay:{external:true, google_pay_token:wallet?.googleToken}} : loan ? {loan} : undefined;
  const bank = await call(input.storeId, "/ecommerce/orders", {external_order_id:input.paymentId,
    callback_url:input.callbackUrl, redirect_urls:{success:input.returnUrl,fail:input.returnUrl}, ttl:input.ttl,
    purchase_units:purchaseUnits({attemptId:input.paymentId,total:input.amount,items:input.items,deliveryFee:input.deliveryFee ?? 0}),
    payment_method:[method], config}, input.paymentId);
  if (typeof bank.id !== "string" || !uuid.test(bank.id)) throw new Error("Invalid BOG order");
  const local = new URL(input.returnUrl);
  const localUrl = local.pathname + local.search;
  if (method === "apple_pay") {
    if (!bank.result || typeof bank.result !== "object" || !bank.result.merchantSessionIdentifier) throw new Error("Invalid Apple merchant session");
    return {providerRef:bank.id, redirectUrl:localUrl, walletSession:bank.result};
  }
  const href = bank._links?.redirect?.href;
  if (!href && method === "google_pay") return {providerRef:bank.id, redirectUrl:localUrl};
  const url = new URL(href);
  if (url.origin !== "https://payment.bog.ge" || url.username || url.password) throw new Error("Invalid BOG redirect");
  return {providerRef:bank.id, redirectUrl:url.href};
}

export async function acceptBogApple(store:string, bankId:string, token:string, key:string) {
  if (!uuid.test(bankId)) throw new Error("Invalid BOG order");
  const result = await call(store, "/ecommerce/orders/" + bankId + "/payment", {apple_pay_token:token}, key);
  return result.id === bankId && result.status === "completed";
}

export async function bogState(store:string, id:string, attemptId:string, total:number):Promise<PaymentOutcome> {
  if (!uuid.test(id)) throw new Error("Invalid BOG order");
  const receipt = await call(store, "/receipt/" + id);
  const state = receiptState(receipt, id, {attemptId,total});
  if (state === "completed") return "succeeded";
  if (state === "rejected") return "failed";
  return ["expired","cancelled"].includes(receipt.order_status?.key) ? "cancelled" : "pending";
}
export async function bogCallback(req:Request) {
  const event = signedCallback(Buffer.from(await req.arrayBuffer()), req.headers.get("Callback-Signature"), verificationKey);
  return event ? {paymentId:event.attemptId, providerRef:event.bankId, outcome:"pending" as const} : null;
}
