import { verify } from "node:crypto";

const api = "https://api-sandbox.bog.ge/payments/v1";
const tokenUrl = "https://oauth2-sandbox.bog.ge/auth/realms/bog/protocol/openid-connect/token";
// Bank of Georgia sandbox callback verification key, published at
// https://api.bog.ge/docs/sandbox/payments/standard-process/callback
const callbackKey = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqczfAuhtxw2iF68kS0Hy
bGSv0ZlDAjsXh6VC8avDl3Vxa9qCn6Pzl37Tl2Z21WodiISLeXdhCtOMTeLNUBeb
CYD31y2/MwnhLYqlCk2bOh29fyPc1iT5Eu/k/1IaNRrK9/UVZaTkhOMeEm+aL4y8
5XsE4UjqftEmwrAdbO2G4cCpuoMC9ZXG9gAdr2BFN6i2Vt9eCen5Poj7E1ik7s8T
GyzploVV0NflhwBGeWnvQANUQGr87gsP5k2JG1z5EwnMybJQ7i3XT726rJMaV6QW
sY5hP72Mtv1I1zL2d9FXm9FWOzbpcXCyxuEBXvqqOHzogri8C7KRRYKyk97Ri7D6
8wIDAQAB
-----END PUBLIC KEY-----`;

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface BankOrder {
  attemptId: string;
  ttl?: number;
  items: { productId: string; name: string; qty: number; unitPrice: number }[];
  total: number;
  deliveryFee: number;
}

export function sandboxCredentials(store: string) {
  if (!["bog-sandbox", "bank-sandbox"].includes(process.env.PAYMENTS_MODE ?? "")) return null;
  const id = process.env["BOG_SANDBOX_CLIENT_ID_" + store.toUpperCase()];
  const secret = process.env["BOG_SANDBOX_CLIENT_SECRET_" + store.toUpperCase()];
  return id && secret ? { id, secret } : null;
}

async function request(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("BOG sandbox HTTP " + res.status);
  return res.json();
}

async function authorization(store: string) {
  const credentials = sandboxCredentials(store);
  if (!credentials) throw new Error("BOG sandbox is disabled");
  const basic = Buffer.from(credentials.id + ":" + credentials.secret).toString("base64");
  const token = await request(tokenUrl, { method: "POST", headers: { Authorization: "Basic " + basic },
    body: new URLSearchParams({ grant_type: "client_credentials" }) });
  if (typeof token?.access_token !== "string" || !token.access_token) throw new Error("Missing BOG sandbox token");
  return "Bearer " + token.access_token;
}

export function purchaseUnits(order: BankOrder) {
  const sum = order.items.reduce((n, item) => n + item.unitPrice * item.qty, order.deliveryFee);
  if (!Number.isSafeInteger(sum) || sum <= 0 || sum !== order.total) throw new Error("Invalid basket total");
  return { currency: "GEL", total_amount: sum / 100, delivery: { amount: order.deliveryFee / 100 },
    basket: order.items.map(i => ({ product_id: i.productId, description: i.name, quantity: i.qty, unit_price: i.unitPrice / 100 })) };
}

export async function openBankOrder(store: string, order: BankOrder, callbackUrl: string, returnUrl: string) {
  const payload = { external_order_id: order.attemptId, callback_url: callbackUrl, ttl: order.ttl,
    redirect_urls: { success: returnUrl, fail: returnUrl }, payment_method: ["card"], purchase_units: purchaseUnits(order) };
  const bank = await request(api + "/ecommerce/orders", { method: "POST",
    headers: { Authorization: await authorization(store), "Content-Type": "application/json", "Accept-Language": "ka", "Idempotency-Key": order.attemptId },
    body: JSON.stringify(payload) });
  const href = bank?._links?.redirect?.href;
  if (typeof bank?.id !== "string" || !uuid.test(bank.id) || typeof href !== "string"
      || new URL(href).origin !== "https://payment-sandbox.bog.ge" || new URL(href).username || new URL(href).password)
    throw new Error("Invalid BOG sandbox redirect");
  return { bankId: bank.id as string, redirectUrl: href };
}

interface Receipt {
  order_id?: string; external_order_id?: string; order_status?: { key?: string };
  purchase_units?: { currency_code?: string; request_amount?: string; transfer_amount?: string };
}

function tetri(value: unknown) {
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return NaN;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function receiptState(receipt: Receipt, bankId: string, order: Pick<BankOrder, "attemptId" | "total">) {
  const units = receipt?.purchase_units;
  if (receipt?.order_id !== bankId || receipt.external_order_id !== order.attemptId
      || units?.currency_code !== "GEL" || tetri(units.request_amount) !== order.total)
    throw new Error("BOG sandbox receipt mismatch");
  const status = receipt.order_status?.key;
  if (status === "completed" && tetri(units.transfer_amount) !== order.total) throw new Error("BOG sandbox transfer mismatch");
  return status === "completed" || status === "rejected" || status === "expired" || status === "cancelled" ? status : "pending";
}

export async function readBankState(store: string, bankId: string, order: Pick<BankOrder, "attemptId" | "total">) {
  if (!uuid.test(bankId)) throw new Error("Invalid BOG sandbox order id");
  const receipt = await request(api + "/receipt/" + bankId, { headers: { Authorization: await authorization(store) } });
  return receiptState(receipt, bankId, order);
}

export function signedCallback(raw: Buffer, signature: string | null, verificationKey = callbackKey) {
  if (!signature || !verify("RSA-SHA256", raw, verificationKey, Buffer.from(signature, "base64"))) return null;
  try {
    const payload = JSON.parse(raw.toString("utf8"));
    const attemptId = payload?.body?.external_order_id;
    const bankId = payload?.body?.order_id;
    return payload?.event === "order_payment" && typeof attemptId === "string" && uuid.test(attemptId)
      && typeof bankId === "string" && uuid.test(bankId) ? { attemptId, bankId } : null;
  } catch { return null; }
}
