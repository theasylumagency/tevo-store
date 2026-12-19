import "server-only";
import type { Order, OrderItem } from "@/db/schema";
import type { StoreConfig } from "@/config/store";
import { formatTetri } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { pickupDetails } from "@/lib/delivery/pickup";
import { paymentLabel } from "@/lib/orders/settlement";
import { isSandboxBank } from "@/lib/payments/providers";
import { t, type MessageKey } from "@/i18n";

export type MessageEvent = "order_created" | "payment_succeeded" | "payment_failed" | "status_changed";

export interface OutgoingMessage {
  channel: "email" | "telegram";
  audience: "customer" | "staff";
  recipient: string;
  subject?: string;
  body: string;
  html?: string;
  link?: string;           // telegram: "open in admin" button
  dedupe: string;          // unique per order + event + channel + recipient
}

const esc = (s: string | null | undefined) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const tgEsc = (s: string | null | undefined) => (s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export function baseUrl() {
  return (process.env.PUBLIC_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Short customer link for SMS: rodo.ge/o/Ab3dE9xQ (scheme dropped to save characters). */
export function shortLink(o: Order) {
  const url = `${baseUrl()}/o/${o.shortCode}`;
  return url.replace(/^https:\/\//, "");
}

/** Customer email statuses. SMS has a separate allowlist. */
const STATUS_TEXT: Partial<Record<string, MessageKey>> = {
  confirmed: "msg.status.confirmed",
  ready_for_pickup: "msg.status.ready_for_pickup",
  shipped: "msg.status.shipped",
  cancelled: "msg.status.cancelled",
  completed: "msg.status.completed",
};

export function emailBrand(store: StoreConfig) {
  return store.id === "rodo" ? "RODO" : store.name;
}

function cancellationNote(o: Order) {
  const instruction = t(o.deliveryMethod === "pickup" ? "msg.email.cancel.pickup" : "msg.email.cancel.delivery");
  const payment = paymentLabel(o);
  const refund = payment === "refunded" ? t("msg.email.cancel.refunded")
    : payment === "partially_refunded" ? t("msg.email.cancel.partial")
    : payment === "paid" ? t("msg.email.cancel.payment") : "";
  return [instruction, refund].filter(Boolean).join(" ");
}

function deliveryLine(o: Order) {
  const label = o.deliveryMethod === "pickup" ? t("msg.email.pickup") : t("cart.delivery");
  const fee = o.deliveryFee === null ? t("cart.delivery.by_phone") : o.deliveryFee === 0 ? t("cart.delivery.free") : formatTetri(o.deliveryFee);
  return { label, fee };
}

function itemsTable(items: OrderItem[], o: Order) {
  const rows = items.map((i) => `<tr><td style="padding:6px 0">${esc(i.name)} × ${i.quantity}</td>
    <td style="padding:6px 0;text-align:right;white-space:nowrap">${formatTetri(i.lineTotal)}</td></tr>`).join("");
  const { label, fee } = deliveryLine(o);
  return `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
    <tr><td style="padding:6px 0;border-top:1px solid #ddd;color:#666">${label}</td>
        <td style="padding:6px 0;border-top:1px solid #ddd;text-align:right">${esc(fee)}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">${t("cart.total")}</td>
        <td style="padding:6px 0;text-align:right;font-weight:bold">${formatTetri(o.total)}</td></tr></table>`;
}

export function deliveryMailHtml(store:StoreConfig,title:string,body:string,link:string) {
  // The plain-text version already includes the URL. Show the private link only as a button in HTML.
  const details = body.endsWith("\n" + link) ? body.slice(0, -link.length).trimEnd() : body;
  const content = details.startsWith(title) ? details.slice(title.length).replace(/^\s*·?\s*/, "") : details;
  return emailShell(store,title,`<div style="white-space:pre-line">${esc(content)}</div><p><a href="${esc(link)}">${t("msg.email.link")}</a></p>`);
}

function emailShell(store: StoreConfig, title: string, inner: string) {
  const brand = emailBrand(store);
  const heading = title.startsWith(brand + " · ") ? title.slice(brand.length + 3) : title;
  return `<!doctype html><html lang="ka"><body style="margin:0;background:#f6f5f2;font-family:Arial,sans-serif;color:#1d1f1c">
<div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#fff;border:1px solid #e3e1db;border-radius:10px;padding:24px">
<p style="margin:0 0 4px;color:#5a5f57;font-size:13px">${esc(brand)}</p>
<h1 style="margin:0 0 16px;font-size:20px">${esc(heading)}</h1>${inner}</div>
<p style="color:#5a5f57;font-size:12px;margin-top:12px">${esc(store.contact.phone ?? "")} ${esc(store.contact.email ?? "")}</p></div></body></html>`;
}

function textItems(items: OrderItem[], o: Order) {
  const { label, fee } = deliveryLine(o);
  return [...items.map((i) => `- ${i.name} × ${i.quantity}: ${formatTetri(i.lineTotal)}`),
    `${label}: ${fee}`, `${t("cart.total")}: ${formatTetri(o.total)}`].join("\n");
}

/** All messages an event produces. Pure function: easy to read, easy to test. */
export function buildMessages(event: MessageEvent, o: Order, items: OrderItem[], store: StoreConfig,
                              staff: { emails: string[]; telegram: string[] }, purchaseDocument?: string | null): OutgoingMessage[] {
  const out: OutgoingMessage[] = [];
  const sandbox = isSandboxBank(o.bankProvider);
  const testLabel = o.paymentMethod === "installment" ? "სატესტო განვადება" : "სატესტო გადახდა";
  const n = o.number!;
  const vars = { n, total: formatTetri(o.total)! };
  const orderLink = `${baseUrl()}/o/${o.shortCode}`;
  const pickup = o.deliveryMethod === "pickup";
  const point = pickup && o.pickupPoint ? pickupDetails(o.pickupPoint) : "";
  const thanks = t(store.id === "agrotrade" ? "msg.email.thanks.formal" : "msg.email.thanks");
  // A receipt can arrive after fulfillment. Direct buyers to current status, never ask them to wait again.
  const next = t(pickup ? "msg.email.next.pickup" : "msg.email.next.delivery");
  const key = (suffix: string, ch: string, to: string) => `${o.id}:${suffix}:${ch}:${to}`;
  const customerEmail = (suffix: string, subjectKey: MessageKey, lead: string) => {
    if (!o.customerEmail) return;
    const subject = [emailBrand(store), "№" + n, sandbox ? testLabel : t(subjectKey)].join(" · ");
    if (sandbox) lead = "ეს სატესტო ოპერაციაა. თანხა რეალურად არ ჩამოგჭრიათ. შეკვეთის სტატუსი იხილეთ ბმულზე.";
    // The accepted terms also promise a copy at formal confirmation.
    const copy = purchaseDocument && (event === "order_created" || event === "payment_succeeded" || (event === "status_changed" && o.status === "confirmed")) ? purchaseDocument : "";
    const location = point && !copy.includes(point) && ["new", "confirmed", "ready_for_pickup"].includes(o.status) ? point : "";
    const contact = [store.contact.phone, store.contact.email].filter(Boolean).join(" · ");
    out.push({ channel: "email", audience: "customer", recipient: o.customerEmail, subject,
      body: [subject, lead, location, textItems(items, o), `${t("msg.email.link")} · ${orderLink}`, contact, copy].filter(Boolean).join("\n\n"),
      html: emailShell(store, subject, `<p style="margin:0 0 16px;white-space:pre-line">${esc(lead)}</p>
        ${location ? `<p>${esc(location)}</p>` : ""}${itemsTable(items, o)}
        <p style="margin:20px 0 0"><a href="${esc(orderLink)}" style="background:#2f6b3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${t("msg.email.link")}</a></p>${copy ? `<div style="margin-top:32px;border-top:1px solid #ddd;padding-top:16px;white-space:pre-wrap">${esc(copy)}</div>` : ""}`),
      dedupe: key(suffix, "email", o.customerEmail) });
  };
  const staffNew = () => {
    const subject = sandbox ? `${testLabel} · №${n}` : t("msg.staff.subject", vars);
    const admin = `${baseUrl()}/admin/orders/${n}`;
    const who = `${o.customerName}, ${formatPhone(o.customerPhone)}`;
    const where = o.deliveryMethod === "delivery" ? [o.region, o.city, o.address].filter(Boolean).join(", ")
      : [t("msg.email.pickup"), point].filter(Boolean).join(" · ");
    const pay = sandbox ? "სატესტო ოპერაციაა. თანხა არ ჩარიცხულა. საქონელს ნუ გასცემთ და ნუ გაგზავნით."
      : `${t(`checkout.payment.${o.paymentMethod}` as MessageKey)} — ${t(`pay.${o.paymentStatus}` as MessageKey)}`;
    const emailPay = !sandbox && o.paymentMethod === "installment" && o.paymentStatus === "paid" ? t("msg.email.installment.staff") : pay;
    const emailSubject = emailBrand(store) + " · " + subject;
    for (const to of staff.emails) {
      out.push({ channel: "email", audience: "staff", recipient: to, subject: emailSubject,
        body: `${who}\n${where}\n${emailPay}\n\n${textItems(items, o)}${o.comment ? `\n\n„${o.comment}“` : ""}\n\n${admin}`,
        html: emailShell(store, emailSubject, `<p style="margin:0 0 4px"><b>${esc(o.customerName)}</b>, ${esc(formatPhone(o.customerPhone))}</p>
          <p style="margin:0 0 4px;color:#5a5f57">${esc(where)}</p><p style="margin:0 0 16px;color:#5a5f57">${esc(emailPay)}</p>
          ${itemsTable(items, o)}${o.comment ? `<p style="font-style:italic">„${esc(o.comment)}“</p>` : ""}
          <p style="margin:20px 0 0"><a href="${esc(admin)}">${esc(admin)}</a></p>`),
        dedupe: key("staff_new", "email", to) });
    }
    if (staff.telegram.length) {
      const lines = items.map((i) => `• ${tgEsc(i.name)} × ${i.quantity} — ${formatTetri(i.lineTotal)}`).join("\n");
      const fee = o.deliveryFee === null ? t("cart.delivery.by_phone") : o.deliveryFee === 0 ? t("cart.delivery.free") : formatTetri(o.deliveryFee);
      const body = [
        `🛒 <b>${tgEsc(subject)}</b>`,
        `👤 ${tgEsc(o.customerName)}, <a href="tel:${o.customerPhone}">${tgEsc(formatPhone(o.customerPhone))}</a>`,
        `📍 ${tgEsc(where)}`,
        `💳 ${tgEsc(pay)}`,
        "",
        lines,
        `${tgEsc(deliveryLine(o).label)}: ${tgEsc(fee)}`,
        `<b>${tgEsc(t("cart.total"))}: ${formatTetri(o.total)}</b>`,
        ...(o.comment ? ["", `💬 <i>${tgEsc(o.comment)}</i>`] : []),
      ].join("\n");
      for (const chat of staff.telegram) {
        out.push({ channel: "telegram", audience: "staff", recipient: chat, body, link: admin, dedupe: key("staff_new", "telegram", chat) });
      }
    }
  };

  if (event === "order_created" && o.status === "new" && o.paymentMethod === "cash") {
    const cash = o.paymentStatus === "unpaid" && o.deliveryFee !== null
      ? t(pickup ? "msg.email.cash.pickup" : "msg.email.cash.delivery", vars) : "";
    customerEmail("created", "msg.email.created.subject", [thanks, cash].filter(Boolean).join(" ") + "\n\n" + next);
    staffNew();
  }
  if (event === "payment_succeeded" && o.paymentMethod !== "cash" && o.paymentStatus==="paid" && o.status!=="cancelled") {
    const installment = o.paymentMethod === "installment";
    const payment = t(installment ? "msg.email.installment.lead" : "msg.email.paid.lead", vars);
    customerEmail("paid", installment ? "msg.email.installment.subject" : "msg.email.paid.subject", thanks + " " + payment + "\n\n" + next);
    staffNew();
  }
  if (event === "status_changed" && (o.paymentMethod==="cash" || ["paid","refunded"].includes(o.paymentStatus))) {
    const k = o.status === "completed" && pickup ? "msg.email.collected" : STATUS_TEXT[o.status];
    if (k) {
      const lead = o.status === "cancelled" ? cancellationNote(o) : o.status === "confirmed" ? next
        : o.status === "ready_for_pickup" ? t("msg.email.ready") : o.status === "shipped" ? t("msg.email.shipped")
        : t("msg.email.finished");
      customerEmail(`status_${o.status}`, k, lead);
    }
  }
  return out;
}
