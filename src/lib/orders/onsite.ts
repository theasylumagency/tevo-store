import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import type { Identity } from "@/lib/auth/staff";
import { formatTetri } from "@/lib/money";
import { onsiteDue } from "./settlement";

const inputSchema = z.object({
  orderId: z.uuid(), number: z.string().trim().min(1).max(60), instrument: z.enum(["cash","terminal"]),
  amount: z.string().trim().regex(/^\d{1,8}([,.]\d{1,2})?$/).transform(value => {
    const [whole, fraction = ""] = value.split(/[.,]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }),
  reference: z.string().trim().regex(/^[\p{L}0-9._/-]{0,60}$/u), confirmed: z.literal(true)
}).refine(v => v.instrument !== "terminal" || v.reference.length > 0);

const { staffAccounts, orders, payments, orderEvents } = schema;
type ReceiptResult = "recorded" | "duplicate" | "rejected";

/** Record an already collected payment. Never contact a bank or replay order confirmation. */
export async function confirmOnsitePayment(actor: Identity, input: unknown): Promise<ReceiptResult> {
  const parsed = inputSchema.safeParse(input);
  const id = actor.id, version = actor.version;
  if (!parsed.success || actor.role !== "admin" || !id || !z.uuid().safeParse(id).success || !version) return "rejected";
  const { orderId, number, instrument, reference, amount } = parsed.data;
  const storeId = getStore().id;
  return (await getDb()).transaction(async tx => {
    const [admin] = await tx.select({id: staffAccounts.id, name: staffAccounts.name}).from(staffAccounts)
      .where(and(eq(staffAccounts.storeId, storeId), eq(staffAccounts.id, id), eq(staffAccounts.version, version),
        eq(staffAccounts.role, "admin"), eq(staffAccounts.status, "active"))).for("share");
    if (!admin) return "rejected";
    const [order] = await tx.select().from(orders).where(and(eq(orders.storeId, storeId),
      eq(orders.id, orderId), eq(orders.number, number))).for("update");
    if (!order || order.paymentMethod !== "cash") return "rejected";
    const attempts = await tx.select().from(payments).where(eq(payments.orderId, orderId));
    const existing = attempts.find(p => p.provider === "onsite");
    if (existing) return order.paymentStatus === "paid" && existing.status === "succeeded" &&
      existing.amount === amount && existing.providerRef === (reference || null) &&
      (existing.raw as {instrument?:string} | null)?.instrument === instrument ? "duplicate" : "rejected";
    if (attempts.length || onsiteDue(order) !== amount) return "rejected";

    await tx.insert(payments).values({ orderId, provider: "onsite", method: "cash", status: "succeeded",
      amount, currency: "GEL", providerRef: reference || null, raw: {instrument, staffId: admin.id} });
    await tx.update(orders).set({ paymentStatus: "paid", updatedAt: new Date() }).where(eq(orders.id, orderId));
    await tx.insert(orderEvents).values({orderId, actor: admin.name, type: "onsite_payment",
      note: ["თანხის მიღება დადასტურებულია", formatTetri(amount), instrument === "cash" ? "ნაღდი" : "ტერმინალი",
        reference && "ქვითარი №" + reference].filter(Boolean).join(" · ")});
    return "recorded";
  });
}
