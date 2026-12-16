"use server";

import { updateTag } from "next/cache";
import { cookies, headers } from "next/headers";
import { clearFailures, recordFailure, tooManyAttempts } from "@/lib/auth/rate-limit";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, setStaffSession, requireAdmin } from "@/lib/auth/admin";
import { loginRole } from "@/lib/auth/session";
import { hasStaff, authenticateStaff } from "@/lib/auth/staff";
import { ReservationFailure } from "@/lib/orders/showcase";
import { recordInstallmentSimulation } from "@/lib/orders/tbc-checkout";
import { addNote, changeStatus, getOrderAdmin } from "@/lib/orders/service";
import { confirmOnsitePayment } from "@/lib/orders/onsite";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/status";

export async function loginAction(_prev: { error?: boolean; locked?: boolean }, form: FormData): Promise<{ error?: boolean; locked?: boolean }> {
  const next = String(form.get("next") ?? "/admin");
  const h = await headers();
  // X-Real-IP is set by our reverse proxy (Caddy/nginx); the last X-Forwarded-For hop is the fallback —
  // the first one is client-controlled and would let an attacker dodge the limit.
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "local").trim();
  if (tooManyAttempts(ip)) return { locked: true };
  const email = String(form.get("email") ?? "").trim(), password = String(form.get("password") ?? "");
  const legacy = !email && !await hasStaff() ? loginRole(password) : null;
  const actor = email ? await authenticateStaff(email, password) : legacy ? { role: legacy, label: legacy } : null;
  if (!actor) {
    recordFailure(ip);
    await new Promise((r) => setTimeout(r, 400));   // slow down guessing
    return { error: true };
  }
  clearFailures(ip);
  await setStaffSession(actor);
  const target = /^\/admin(?:[/?]|$)/.test(next) && !next.includes("\\") ? next : "/admin";
  if (actor.role === "editor" && !/^\/admin(?:$|\?|\/(?:catalog|voice)(?:[/?]|$))/.test(target)) redirect("/admin");
  redirect(target);
}

export async function logoutAction() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

export async function changeStatusAction(form: FormData) {
  const actor = await requireAdmin();
  const number = String(form.get("number") ?? "");
  const to = String(form.get("to") ?? "") as OrderStatus;
  if (!ORDER_STATUSES.includes(to)) throw new Error("bad status");
  try { await changeStatus(number, to, String(form.get("note") ?? "").trim().slice(0, 2000) || null, actor.label); }
  catch (error) {
    if (error instanceof ReservationFailure) redirect("/admin/orders/" + encodeURIComponent(number) + "?stock=check");
    throw error;
  }
  updateTag("home-sales");
  redirect(`/admin/orders/${number}`);
}

export async function onsitePaymentAction(form: FormData) {
  const actor = await requireAdmin();
  const number = String(form.get("number") ?? "");
  if (!/^[A-Z]+-[0-9]+$/.test(number)) redirect("/admin/orders");
  const result = actor.id ? await confirmOnsitePayment(actor, {
    number,
    orderId: String(form.get("orderId") ?? ""),
    amount: String(form.get("amount") ?? ""),
    instrument: String(form.get("instrument") ?? ""),
    reference: String(form.get("reference") ?? ""),
    confirmed: form.get("confirmed") === "yes",
  }) : "rejected";
  if (result === "recorded") updateTag("home-sales");
  redirect(`/admin/orders/${number}?receipt=${result}`);
}

export async function installmentSimulationAction(form: FormData) {
  const actor = await requireAdmin();
  const number = String(form.get("number") ?? "");
  const result = form.get("outcome");
  const data = await getOrderAdmin(number);
  const payment = data?.payments[0];
  if (data && payment && payment.id === form.get("attempt") && (result === "succeeded" || result === "failed"))
    await recordInstallmentSimulation(data.order, payment, result, actor.label);
  redirect("/admin/orders/" + encodeURIComponent(number));
}

export async function addNoteAction(form: FormData) {
  const actor = await requireAdmin();
  const number = String(form.get("number") ?? "");
  await addNote(number, String(form.get("note") ?? ""), actor.label);
  redirect(`/admin/orders/${number}`);
}
