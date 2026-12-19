import { OrderSchedules } from "@/components/cart/OrderSchedules";
import { DeliveryChangeForm } from "@/components/cart/DeliveryChangeForm";
import { deliveryCancelled } from "@/lib/delivery/shipment";
import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { currentStaff } from "@/lib/auth/admin";
import { getOrderAdmin } from "@/lib/orders/service";
import { onsiteDue, paymentLabel } from "@/lib/orders/settlement";
import { notificationsForOrder } from "@/lib/messaging/outbox";
import { TRANSITIONS, type OrderStatus } from "@/lib/orders/status";
import { installmentSimulationEnabled, isSandboxBank } from "@/lib/payments/providers";
import { addNoteAction, changeStatusAction, installmentSimulationAction } from "@/app/actions/admin";
import { OrderSummary } from "@/components/OrderSummary";
import { OrderStatusTag, PaymentTag } from "@/components/admin/OrderTags";
import { OnsiteReceipt } from "@/components/admin/OnsiteReceipt";
import { AdminIcon } from "@/components/admin/AdminIcon";
import { formatTetri } from "@/lib/money";
import { t, type MessageKey } from "@/i18n";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata: Metadata = { title: "შეკვეთა", robots: { index: false, follow: false } };

/** What the staff member is expected to do at each step, in plain words. */
const guidance: Record<OrderStatus, string> = {
  pending_payment: "მყიდველს ჯერ არ გადაუხდია. თუ გადახდაზე სხვა გზით შეთანხმდით, შეკვეთა ხელით მიიღე.",
  new: "გადაამოწმე მარაგი და მიწოდების პირობები, საჭიროებისას დაუკავშირდი მყიდველს და დაადასტურე შეკვეთა.",
  confirmed: "მოამზადე პროდუქცია. მზად რომ იქნება, მონიშნე გასატანად ან გაგზავნილად.",
  ready_for_pickup: "პროდუქცია მყიდველს ელოდება. გატანის შემდეგ დაასრულე შეკვეთა.",
  shipped: "შეკვეთა გზაშია. მიწოდების შემდეგ დაასრულე.",
  completed: "", cancelled: "",
};
const actionLabels: Record<OrderStatus, string> = {
  pending_payment: "გადახდის მოლოდინში დაბრუნება",
  new: "მიღება გადახდის გარეშე",
  confirmed: "შეკვეთის დადასტურება",
  ready_for_pickup: "მზადაა გასატანად",
  shipped: "გაგზავნილია",
  completed: "შეკვეთის დასრულება",
  cancelled: "შეკვეთის გაუქმება",
};
const attemptLabels: Record<string, string> = { created: "შექმნილია", pending: "მიმდინარეობს", succeeded: "გადახდილია",
  failed: "ვერ შესრულდა", cancelled: "გაუქმდა" };
const audienceLabels: Record<string, string> = { customer: "მყიდველს", staff: "თანამშრომლებს", admin: "თანამშრომლებს" };

const dt = new Intl.DateTimeFormat("ka-GE", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Tbilisi" });

async function Detail({ params, searchParams }: PageProps<"/admin/orders/[number]">) {
  await connection();
  const staff = await currentStaff();
  if (staff?.role !== "admin") redirect("/admin/login");
  const { number } = await params;
  const data = await getOrderAdmin(number);
  if (!data) notFound();
  const { order, items, payments, events } = data;
  const sp = await searchParams;
  const notes = await notificationsForOrder(order.id);
  const due = payments.length === 0 ? onsiteDue(order) : null;
  const hasReceipt = payments.some(p => p.provider === "onsite" && p.status === "succeeded");
  const payment = paymentLabel(order);
  const sandbox = isSandboxBank(order.bankProvider ?? payments[0]?.provider);
  const next = payment === "refunded" ? [] : (TRANSITIONS[order.status as OrderStatus] ?? []).filter(status => {
    if (!order.deliveryTariff && !order.shipmentSnapshot) return true;
    if (["ready_for_pickup", "shipped", "completed"].includes(status)) return false;
    const pending = order.status === "pending_payment" && payments.some(p => ["created", "opening", "pending"].includes(p.status));
    return status !== "cancelled" || (order.paymentStatus !== "paid" && !pending);
  });

  const delivery = order.deliveryMethod === "delivery";
  const forward = next.filter(s => s !== "cancelled");
  // When an order can go either way, the delivery method decides which step is the usual one.
  const primary = forward.find(s => s === (delivery ? "shipped" : "ready_for_pickup")) ?? forward[0];
  const canCancel = next.includes("cancelled");

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link href="/admin/orders" className="text-sm text-ink-2 hover:text-ink">{t("admin.back")}</Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1>{order.number}</h1>
          <span data-testid="admin-status"><OrderStatusTag status={order.status} /></span>
          {sandbox ? <strong className="tone" data-tone="wait">ტესტი · {t(`pay.${payment}` as MessageKey)}</strong> : <PaymentTag status={payment} />}
          <span className="text-sm text-ink-2">{dt.format(order.createdAt)} · {formatTetri(order.total)}</span>
        </div>
      </header>

      {sandbox && <p role="alert" className="desk-alert"><strong>სატესტო გადახდა.</strong> თანხა რეალურად არ ჩარიცხულა. ამ გადახდის საფუძველზე საქონელს ნუ გასცემთ და ნუ გაგზავნით.</p>}
      {!sandbox && payments.some(p => p.hubPending) && <p role="status" className="desk-alert">ბანკის პასუხი მიღებულია. ხიდის დასტურს ველოდებით. საქონლის გაცემამდე გადაამოწმეთ ჯავშანი.</p>}
      {sp.stock === "check" && <p role="alert" className="desk-alert">გადაამოწმეთ ჯავშანი ხიდში. მომზადება და გაცემა საწყობის თანამშრომელმა უნდა დაადასტუროს.</p>}
      {sp.receipt === "rejected" && <p role="alert" className="desk-alert">თანხის მიღება ვერ დადასტურდა. გადაამოწმე შეკვეთის მიმდინარე სტატუსი, თანხა და ქვითრის ნომერი.</p>}
      {hasReceipt && sp.receipt === "duplicate" && <p role="status">თანხის მიღება უკვე აღრიცხულია. ჩანაწერი არ გაორებულა.</p>}
      {hasReceipt && sp.receipt === "recorded" && <p role="status">თანხის მიღება დადასტურებულია.</p>}
      {due !== null ? (
        staff.id ? <OnsiteReceipt key={order.id + "-" + due} orderId={order.id} number={number} due={due} /> :
          <p role="status" className="desk-alert">თანხის მიღების დასადასტურებლად შედი ადმინისტრატორის პირადი ანგარიშით.</p>
      ) : payment === "awaiting_receipt" ? (
        <p role="status" className="desk-alert">თანხის მიღების დადასტურება ჯერ შეუძლებელია. გადაამოწმე ჩაბარება, შეკვეთის ცვლილებები და საბოლოო ჯამი.</p>
      ) : <section className="next-step" data-done={next.length === 0 ? "" : undefined} aria-labelledby="next-step-title">
        <header><h2 id="next-step-title">{next.length ? "შემდეგი ნაბიჯი" : t("admin.change_status")}</h2>
          <p>{next.length === 0 ? (order.status === "cancelled" ? "შეკვეთა გაუქმებულია — სტატუსი აღარ იცვლება." : t("admin.no_transitions"))
            : sandbox ? "სტატუსის შეცვლამდე გადაამოწმე სატესტო ჯავშანი ხიდში." : guidance[order.status as OrderStatus]}</p></header>
        {forward.length > 0 && (
          <form action={changeStatusAction}>
            <input type="hidden" name="number" value={order.number!} />
            {[primary, ...forward.filter(s => s !== primary)].map((s) => (
              <button key={s} name="to" value={s} data-testid={`to-${s}`} className={s === primary ? "btn-primary" : "btn-quiet"}>
                {s === primary && <AdminIcon name="check" size={18}/>}{actionLabels[s]}
              </button>
            ))}
            <input name="note" aria-label={t("admin.note")} placeholder="შენიშვნა (არასავალდებულო)" />
          </form>
        )}
        {canCancel && <details>
          <summary>შეკვეთის გაუქმება</summary>
          <form action={changeStatusAction}>
            <input type="hidden" name="number" value={order.number!} />
            <input name="note" aria-label="გაუქმების მიზეზი" placeholder="მიზეზი — ჩანს შეკვეთის ისტორიაში" />
            <button name="to" value="cancelled" data-testid="to-cancelled" className="btn-danger">{actionLabels.cancelled}</button>
          </form>
        </details>}
      </section>}

      {order.deliveryTariff && order.khidiSyncedAt && !deliveryCancelled(order) && <DeliveryChangeForm id={crypto.randomUUID()} number={order.number!}
        locality={order.deliveryTariff.destination && order.region && order.city ? {region:order.region,city:order.city} : undefined} staff/>}
      <OrderSchedules order={order} items={items} staff bankPending={payments.some(p=>p.hubPending)}/>
      <OrderSummary order={order} items={items} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("admin.history")}</h2>
          <ol className="space-y-3 text-sm">
            {events.map((e) => (
              <li key={e.id} className="border-l-2 border-line pl-3">
                <span className="text-xs text-ink-2">{dt.format(e.createdAt)} · {["customer","admin","payment","system"].includes(e.actor) ? t(`admin.actor.${e.actor}` as MessageKey) : e.actor}</span>
                <span className="block">
                  {e.toStatus ? <>{e.fromStatus ? `${t(`status.${e.fromStatus}` as MessageKey)} → ` : ""}{t(`status.${e.toStatus}` as MessageKey)}</> : null}
                  {e.note ? <span className="block text-ink-2">{e.note}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          <form action={addNoteAction} className="mt-4 flex gap-2">
            <input type="hidden" name="number" value={order.number!} />
            <input name="note" aria-label={t("admin.add_note")} placeholder={t("admin.add_note")} className="min-w-0 flex-1 rounded-card border border-line px-3 py-2 text-sm" />
            <button className="btn-quiet">{t("admin.save")}</button>
          </form>
        </section>
        <section className="rounded-card border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("admin.payments")}</h2>
          {installmentSimulationEnabled(order.storeId) && payments[0]?.provider === "installment-simulation" && payments[0].status === "pending" && (
            <form action={installmentSimulationAction} className="mb-4 space-y-2 rounded-card border border-dashed border-line p-3">
              <p className="text-sm">სატესტო განვადება: ბანკის პასუხის იმიტაცია</p>
              <input type="hidden" name="number" value={order.number!} />
              <input type="hidden" name="attempt" value={payments[0].id} />
              <div className="flex gap-2">
                <button name="outcome" value="succeeded" className="btn-primary">განვადება გაიცა</button>
                <button name="outcome" value="failed" className="btn-quiet">ბანკმა უარი თქვა</button>
              </div>
            </form>
          )}
          <ul className="divide-y divide-line text-sm">
            {payments.map((p) => p.provider === "onsite" ? (
              <li key={p.id} className="space-y-1 py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>{onsiteLabel(p.raw)}</span>
                  <strong>{formatTetri(p.amount)}</strong>
                </div>
                <p>მიღება დადასტურდა · {dt.format(p.createdAt)}</p>
                {p.providerRef && <p className="break-all text-ink-2">ქვითარი №{p.providerRef}</p>}
              </li>
            ) : (
              <li key={p.id} className="py-2">
                <div className="flex justify-between gap-2">
                  <span>{isSandboxBank(p.provider) && "ტესტი · "}{walletLabel(p.raw) ?? t(`checkout.payment.${p.method}` as MessageKey)}</span>
                  <span className="whitespace-nowrap">{formatTetri(p.amount)} · {attemptLabels[p.status] ?? p.status}</span>
                </div>
                <details className="tech-details"><summary>ტექნიკური დეტალები</summary>
                  <p className="text-xs text-ink-2 break-all">{p.provider} · {p.providerRef}</p></details>
              </li>
            ))}
            {!payments.length && <li className="text-ink-2">{order.paymentMethod === "cash" ? "მყიდველი ადგილზე იხდის — ონლაინ მცდელობა არ იქმნება." : "გადახდის მცდელობა ჯერ არ ყოფილა."}</li>}
          </ul>
          <h2 className="mb-3 mt-6 font-semibold">{t("admin.notifications")}</h2>
          <ul className="space-y-2 text-sm" data-testid="admin-notifications">
            {notes.map((n) => (
              <li key={n.id} className="border-l-2 border-line pl-3">
                <span className="text-xs text-ink-2">{dt.format(n.createdAt)} · {n.channel.toUpperCase()} · {audienceLabels[n.audience] ?? n.audience} · {n.recipient}</span>
                <span className="block">{n.subject ?? (n.channel === "telegram" ? n.body.split("\n")[0].replace(/<[^>]+>/g, "") : n.body)}</span>
                <span className={`text-xs ${n.status === "sent" ? "text-accent" : n.status === "failed" ? "text-warn" : "text-ink-2"}`}>
                  {t(`admin.notif.${n.status}` as MessageKey)}{n.attempts > 1 ? ` (${n.attempts})` : ""}{n.lastError ? ` — ${n.lastError}` : ""}
                </span>
              </li>
            ))}
            {!notes.length && <li className="text-ink-2">შეტყობინება ჯერ არ გაგზავნილა.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default function AdminOrderPage(props: PageProps<"/admin/orders/[number]">) {
  return <Suspense fallback={<AdminLoading/>}><Detail {...props} /></Suspense>;
}


function onsiteLabel(raw: unknown) {
  const method = (raw as { instrument?: string } | null)?.instrument;
  return method === "terminal" ? "ბარათი ტერმინალით" : method === "cash" ? "ნაღდი ფული" : "ადგილზე გადახდა";
}

function walletLabel(raw: unknown) {
  const wallet = (raw as {wallet?:string} | null)?.wallet;
  return wallet === "applePay" ? "Apple Pay" : wallet === "googlePay" ? "Google Pay" : null;
}
