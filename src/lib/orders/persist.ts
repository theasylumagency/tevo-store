import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { StoreDatabase } from "@/db";
import { schema } from "@/db";
import { purchaseConditions } from "@/content/purchase-documents";
import { pickupDetails } from "@/lib/delivery/pickup";
import { storeProfileFromSettings } from "@/lib/settings";
import { localityLabel } from "@/lib/delivery/tariff";
import { formatTetri } from "@/lib/money";
import { t } from "@/i18n";
import type { StoreConfig } from "@/config/store";
import type { CheckoutInput } from "./service";
import type { Quote } from "./quote";

type Transaction = Parameters<Parameters<StoreDatabase["transaction"]>[0]>[0];
const { orders, orderItems, orderEvents } = schema;
const newToken = () => randomBytes(24).toString("base64url");
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const newShortCode = () => Array.from(randomBytes(8), b => B62[b % 62]).join("");

export async function captureConditions(tx: Transaction, store: StoreConfig, version: string, options: { localPickup: boolean }) {
  if (version !== store.termsVersion) return null;
  const [settings] = await tx.select({ data: schema.storeSettings.data }).from(schema.storeSettings)
    .where(eq(schema.storeSettings.storeId, store.id));
  return purchaseConditions(storeProfileFromSettings(store, settings?.data), options);
}

/** Internal persistence only. Callers must authenticate/validate their own quote
 * and hold the relevant locks. Never expose this helper as a server action. */
export async function insertValidatedOrder(tx: Transaction, store: StoreConfig,
  input: Omit<CheckoutInput, "items" | "displayedPrices"> & { termsVersion: string },
  quote: Pick<Quote, "lines" | "subtotal" | "catalogVersion" | "tariff">,
  deliveryFee: number, eventNote?: string, frozenConditions?: string | null) {
  const online = input.paymentMethod !== "cash";
  const total = quote.subtotal + deliveryFee;
  const tariff = quote.tariff;
  const destination = tariff?.destination;
  const feeMinor = destination && tariff?.zonal ? tariff.zonal.fees[destination.zone] : tariff?.feeMinor;
  if (input.deliveryMethod === "delivery" && tariff?.zonal && !destination)
    throw new Error("Missing validated destination");
  const [row] = await tx.insert(orders).values({
    storeId: store.id,
    status: online ? "pending_payment" : "new",
    bankProvider:input.bankProvider, installmentTerms:input.loan,
    paymentMethod: input.paymentMethod,
    paymentStatus: online ? "pending" : "unpaid",
    customerName: input.name,
    customerPhone: input.phone,
    customerEmail: input.email || null,
    deliveryMethod: input.deliveryMethod,
    region: input.deliveryMethod === "delivery" ? input.region || null : null,
    city: input.deliveryMethod === "delivery" ? (destination ? localityLabel(destination) : input.city || null) : null,
    address: input.deliveryMethod === "delivery" ? input.address || null : null,
    comment: input.comment || null,
    subtotal: quote.subtotal,
    deliveryFee,
    deliveryTariff: tariff ? {revision:tariff.revision,thresholdMinor:tariff.thresholdMinor,feeMinor,
      zonal:tariff.zonal,destination} : null,
    pickupPoint:input.deliveryMethod==="pickup" ? quote.tariff?.pickupPoints?.find(p=>p.id===input.pickupId)??null : null,
    total,
    accessToken: newToken(),
    shortCode: newShortCode(),
    termsVersion: input.termsVersion,
    consentedAt: new Date(),
    catalogVersion: quote.catalogVersion,
  }).returning();
  const number = `${store.orderPrefix}-${100000 + row.seq}`;
  const [withNumber] = await tx.update(orders).set({ number }).where(eq(orders.id, row.id)).returning();
  await tx.insert(orderItems).values(quote.lines.map((l) => ({
    orderId: row.id, productId: l.productId, slug: l.slug, name: l.name, model: l.model, brand: l.brand,
    unitPrice: l.unitPrice, quantity: l.qty, lineTotal: l.lineTotal,
  })));
  const pickup = withNumber.deliveryMethod === "pickup";
  const conditions = frozenConditions === undefined
    ? await captureConditions(tx, store, input.termsVersion, { localPickup: pickup && !quote.tariff })
    : frozenConditions;
  if (conditions) {
    const body = [
      t("order.title", { n: number }),
      withNumber.createdAt.toLocaleDateString("ka-GE", { timeZone: "Asia/Tbilisi" }),
      ...quote.lines.map(l => `${l.name} · ${l.qty} × ${formatTetri(l.unitPrice)} = ${formatTetri(l.lineTotal)}`),
      `${t(pickup ? "msg.email.pickup" : "cart.delivery")}: ${formatTetri(deliveryFee)}`, `${t("cart.total")}: ${formatTetri(total)}`,
      t(`checkout.payment.${input.paymentMethod}`), t(`checkout.delivery.${input.deliveryMethod}`),
      [withNumber.region, withNumber.city, withNumber.address].filter(Boolean).join(", "),
      withNumber.pickupPoint && pickupDetails(withNumber.pickupPoint),
      input.comment,
      !pickup && tariff && feeMinor !== undefined && `უფასო მიწოდების ზღვარი ${formatTetri(tariff.thresholdMinor)} · ამ მისამართზე ზღვარს ქვემოთ ${formatTetri(feeMinor)}`,
      conditions,
    ].filter(Boolean).join("\n\n");
    await tx.insert(schema.orderDocuments).values({ orderId: row.id, body });
  }
  await tx.insert(orderEvents).values({ orderId: row.id, type: "created", toStatus: withNumber.status, actor: "customer", note: eventNote ?? null });
  return withNumber;
}
