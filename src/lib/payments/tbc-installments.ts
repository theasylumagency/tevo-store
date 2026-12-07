import "server-only";
import https from "node:https";
import { uuid } from "./bog-sandbox";
import type { CreatePaymentInput } from "./types";

const base = "https://test-api.tbcbank.ge";
const applications = base + "/v1/online-installments/applications";
const merchantKey = "000000000-ce21da5e-da92-48f3-8009-4d438cbcc137";

export function installmentCredentials(store: string) {
  const key = process.env["TBC_INSTALLMENT_API_KEY_" + store.toUpperCase()];
  const secret = process.env["TBC_INSTALLMENT_API_SECRET_" + store.toUpperCase()];
  return key && secret ? { key, secret } : null;
}

async function authorization(store: string) {
  const credentials = installmentCredentials(store);
  if (!credentials) throw new Error("Missing TBC installment credentials");
  const auth = Buffer.from(credentials.key + ":" + credentials.secret).toString("base64");
  const response = await fetch(base + "/oauth/token", { method: "POST", redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(10000), headers: { Authorization: "Basic " + auth },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "online_installments" }) });
  if (!response.ok) throw new Error("TBC authorization HTTP " + response.status);
  const data = await response.json();
  if (typeof data.access_token !== "string" || !data.access_token) throw new Error("Missing TBC token");
  return "Bearer " + data.access_token;
}

export async function openInstallment(input: CreatePaymentInput) {
  const products = input.items.map(i => ({ name: i.name, price: i.unitPrice / 100, quantity: i.qty }));
  const delivery = input.deliveryFee ?? 0;
  const total = input.items.reduce((n, i) => n + i.qty * i.unitPrice, delivery);
  if (!Number.isSafeInteger(total) || total <= 0 || total !== input.amount) throw new Error("Invalid installment basket");
  if (delivery) products.push({ name: "მიწოდება", price: delivery / 100, quantity: 1 });
  const response = await fetch(applications, { method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { Authorization: await authorization(input.storeId), "Content-Type": "application/json" },
    body: JSON.stringify({ merchantKey, campaignId: "204", invoiceId: input.paymentId, priceTotal: total / 100, products }) });
  if (response.status !== 201) throw new Error("TBC application HTTP " + response.status);
  const { sessionId } = await response.json();
  const url = new URL(response.headers.get("location") ?? "");
  if (typeof sessionId !== "string" || !uuid.test(sessionId) || url.protocol !== "https:" || url.username || url.password ||
    !/(^|\.)(tbcbank\.ge|tbcganvadeba\.ge|tbc\.ge)$/.test(url.hostname)) throw new Error("Invalid TBC application");
  return { providerRef: sessionId, redirectUrl: url.href };
}

// TBC requires a JSON body on GET. The Fetch standard does not support that request.
export const installmentTransport = {
  async status(url: string, authorization: string): Promise<{ amount: number; statusId: number }> {
    const body = JSON.stringify({ merchantKey });
    return new Promise((resolve, reject) => {
      const req = https.request(url, { method: "GET", signal: AbortSignal.timeout(10000),
        headers: { Authorization: authorization, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, res => {
        let text = "";
        res.setEncoding("utf8");
        res.on("error", reject);
        res.on("data", chunk => { text += chunk; if (text.length > 32768) req.destroy(new Error("Oversized TBC response")); });
        res.on("end", () => {
          try {
            if (res.statusCode !== 200) throw new Error("TBC status HTTP " + res.statusCode);
            resolve(JSON.parse(text));
          } catch (err) { reject(err); }
        });
      });
      req.on("error", reject);
      req.end(body);
    });
  }
};

export async function installmentState(store: string, session: string, total: number) {
  if (!uuid.test(session)) throw new Error("Invalid TBC session");
  const data = await installmentTransport.status(applications + "/" + session + "/status", await authorization(store));
  if (!Number.isInteger(data.statusId) || data.statusId < 0 || data.statusId > 11 ||
    !Number.isFinite(data.amount) || Math.round(data.amount * 100) !== total) throw new Error("TBC receipt mismatch");
  return data.statusId;
}

export async function decideInstallment(store: string, session: string, action: "confirm" | "cancel") {
  if (!uuid.test(session)) throw new Error("Invalid TBC session");
  const res = await fetch(applications + "/" + session + "/" + action, { method: "POST", redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(10000), headers: { Authorization: await authorization(store), "Content-Type": "application/json" },
    body: JSON.stringify({ merchantKey }) });
  if (!res.ok) throw new Error("TBC decision HTTP " + res.status);
}
