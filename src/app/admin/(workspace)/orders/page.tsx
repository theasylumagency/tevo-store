import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth/admin";
import { paymentLabel } from "@/lib/orders/settlement";
import { isSandboxBank } from "@/lib/payments/providers";
import { listOrders } from "@/lib/orders/service";
import { ORDER_STATUSES } from "@/lib/orders/status";
import { OrderStatusTag, PaymentTag } from "@/components/admin/OrderTags";
import { AdminIcon } from "@/components/admin/AdminIcon";
import { formatTetri } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { t, type MessageKey } from "@/i18n";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata: Metadata = { title: "შეკვეთები", robots: { index: false, follow: false } };

const dt = new Intl.DateTimeFormat("ka-GE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tbilisi" });

async function Orders({ searchParams }: PageProps<"/admin/orders">) {
  await connection();
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/orders");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && (ORDER_STATUSES as readonly string[]).includes(sp.status) ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : undefined;
  const { rows, counts } = await listOrders({ status, q });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tab = (s: string | undefined, label: string, n: number) => (
    <Link key={s ?? "all"} href={s ? `/admin/orders?status=${s}` : "/admin/orders"} aria-current={status === s ? "page" : undefined}
      data-empty={n === 0 ? "" : undefined}>{label} <span>{n}</span></Link>
  );
  return (
    <div className="space-y-5">
      <header className="page-head"><div><h1>{t("admin.title")}</h1>
        <p>ახალი შეკვეთა ჯერ გადაამოწმე და დაადასტურე. სტატუსის შეცვლისას მყიდველი შეტყობინებას იღებს.</p></div></header>
      <nav className="pill-tabs" aria-label="სტატუსის მიხედვით">
        {tab(undefined, t("admin.all"), total)}
        {ORDER_STATUSES.map((s) => tab(s, t(`status.${s}` as MessageKey), counts[s] ?? 0))}
      </nav>
      <form className="search-field" role="search">
        {status && <input type="hidden" name="status" value={status} />}
        <AdminIcon name="search" size={18}/>
        <input name="q" type="search" aria-label={t("admin.search")} defaultValue={q} placeholder={t("admin.search")} />
        <button>{t("search.button")}</button>
      </form>
      {rows.length === 0 ? <div className="rounded-card border border-dashed border-line p-8 text-center text-ink-2">
        <p>{q ? "ამ ძიებით შეკვეთა ვერ მოიძებნა." : t("admin.empty")}</p>
        {(q || status) && <Link href="/admin/orders" className="mt-2 inline-block text-accent underline">ყველა შეკვეთის ნახვა</Link>}
      </div> : (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="row-link-table w-full text-sm" data-testid="orders-table">
            <thead className="border-b border-line text-left text-xs text-ink-2">
              <tr>{(["number", "date", "customer", "total", "status", "payment"] as const).map((c) =>
                <th key={c} className="px-4 py-2.5 font-medium">{t(`admin.col.${c}`)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-semibold"><Link href={`/admin/orders/${o.number}`} className="row-link">{o.number}</Link></td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-2">{dt.format(o.createdAt)}</td>
                  <td className="px-4 py-3">{o.customerName}<span className="block text-xs text-ink-2">{formatPhone(o.customerPhone)}</span></td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatTetri(o.total)}</td>
                  <td className="px-4 py-3"><OrderStatusTag status={o.status} /></td>
                  <td className="px-4 py-3">{isSandboxBank(o.bankProvider)
                    ? <strong className="tone" data-tone="wait">ტესტი · {t(`pay.${paymentLabel(o)}` as MessageKey)}</strong>
                    : <PaymentTag status={paymentLabel(o)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminPage(props: PageProps<"/admin/orders">) {
  return <Suspense fallback={<AdminLoading/>}><Orders {...props} /></Suspense>;
}
