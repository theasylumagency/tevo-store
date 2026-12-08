import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth/admin";
import { listPurchaseRequests } from "@/lib/requests/service";
import { REQUEST_STATUSES, REQUEST_LABELS, type RequestStatus } from "@/lib/requests/model";
import { formatPhone } from "@/lib/phone";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata: Metadata = { title: "მოთხოვნები", robots: { index: false, follow: false } };
const dt = new Intl.DateTimeFormat("ka-GE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tbilisi" });

async function Requests({ searchParams }: PageProps<"/admin/requests">) {
  await connection();
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/requests");
  const sp = await searchParams;
  const status = REQUEST_STATUSES.find(s => s === sp.status);
  const rows = await listPurchaseRequests(status);
  function tab(s: RequestStatus | undefined, label: string) {
    return <Link key={s ?? "all"} href={s ? "/admin/requests?status=" + s : "/admin/requests"}
      aria-current={s === status ? "page" : undefined}>{label}</Link>;
  }
  return <div className="space-y-5">
    <header className="page-head"><div><h1>მოთხოვნები</h1>
      <p>მყიდველი აზუსტებს ფასს, მარაგს ან მიწოდებას. უპასუხე სრული შეთავაზებით — ეს ჩანაწერები შეკვეთად არ ითვლება, სანამ მყიდველი არ დაადასტურებს.</p></div></header>
    <nav className="pill-tabs" aria-label="სტატუსის მიხედვით">{tab(undefined, "ყველა")}{REQUEST_STATUSES.map(s => tab(s, REQUEST_LABELS[s]))}</nav>
    {!rows.length ? <div className="rounded-card border border-dashed border-line p-8 text-center text-ink-2">
      <p>{status ? "ამ სტატუსით მოთხოვნა არ არის." : "მოთხოვნები ჯერ არ შემოსულა. მყიდველის შეკითხვა აქ გამოჩნდება."}</p></div>
    : <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table className="row-link-table w-full text-sm" data-testid="purchase-requests-table">
        <thead className="border-b border-line text-left text-xs text-ink-2"><tr>
          {["მყიდველი", "პროდუქტები", "თარიღი", "სტატუსი"].map(c => <th key={c} className="px-4 py-2.5 font-medium">{c}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">{rows.map(r => <tr key={r.id}>
          <td className="px-4 py-3"><Link href={"/admin/requests/" + r.id} className="row-link font-semibold">{r.name}</Link>
            <span className="block text-xs text-ink-2">{formatPhone(r.phone)}</span></td>
          <td className="px-4 py-3">{r.lines[0]?.name ?? "—"}{r.lines.length > 1 && <span className="text-ink-2"> და კიდევ {r.lines.length - 1}</span>}</td>
          <td className="whitespace-nowrap px-4 py-3 text-ink-2">{dt.format(r.createdAt)}</td>
          <td className="px-4 py-3"><span className="tone" data-tone={tones[r.status]}>{REQUEST_LABELS[r.status]}</span></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {rows.length === 100 && <p className="text-sm text-ink-2">ნაჩვენებია ბოლო 100 მოთხოვნა. გამოიყენეთ სტატუსის ფილტრი.</p>}
  </div>;
}
const tones: Record<RequestStatus, string> = { new: "act", in_review: "wait", answered: "progress", closed: "quiet" };
export default function AdminRequests(props: PageProps<"/admin/requests">) {
  return <Suspense fallback={<AdminLoading/>}><Requests {...props} /></Suspense>;
}
