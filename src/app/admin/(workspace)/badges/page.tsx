import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { catalogRole } from "@/lib/auth/admin";
import { getUnpricedIndex } from "@/lib/catalog";
import { requestTime } from "@/lib/homepage/cache";
import { homeEligible } from "@/lib/homepage/selection";
import { upcomingPicks } from "@/lib/badges/service";
import { FREQUENT_MIN_ORDERS, FREQUENT_PER_CATEGORY, NEW_DAYS, validDay, tbilisiDay } from "@/lib/badges/model";
import { dailyPickAction } from "@/app/actions/badges";
import { button, field, primary } from "../catalog/styles";

export const metadata = { title: "პროდუქტის ბეიჯები" };
async function Editor({ searchParams }: PageProps<"/admin/badges">) {
  const role = await catalogRole();
  if (!role) redirect("/admin/login?next=/admin/badges");
  if (role !== "admin") redirect("/admin/catalog");
  const today = tbilisiDay(await requestTime());
  const [index, days, sp] = await Promise.all([getUnpricedIndex(), upcomingPicks(today), searchParams]);
  const day = typeof sp.day === "string" && validDay(sp.day) && sp.day >= today ? sp.day : today;
  const existing = days.find(d => d.day === day);
  const products = index.visible.filter(homeEligible).sort((a,b) => a.name.localeCompare(b.name, "ka"));
  const available = products.some(p => p.id === existing?.productId);
  const panel = "space-y-3 rounded-card border border-line bg-surface p-5";
  return <div className="mx-auto max-w-4xl space-y-5"><header><h1 className="text-2xl font-bold">პროდუქტის ბეიჯები</h1></header>
    {typeof sp.error === "string" && <p role="alert" className="text-warn">{sp.error}</p>}
    {(sp.done === "save" || sp.done === "remove") && <p role="status" className="text-accent">{sp.done === "save" ? "დღის პროდუქტი შენახულია." : "გამორჩევა მოხსნილია."}</p>}
    <section className={panel}><h2 className="text-lg font-semibold">დღის პროდუქტი</h2>
      <form className="flex flex-wrap items-end gap-2"><label className="text-sm">დღე · თბილისის დრო
        <input className={field} name="day" type="date" defaultValue={day} min={today} required/></label><button className={button}>დღის გახსნა</button></form>
      <form key={day + (existing?.revision ?? "")} action={dailyPickAction} className="space-y-3">
        <input name="day" type="hidden" value={day}/><input name="revision" type="hidden" value={existing?.revision ?? ""}/>
        <label className="block text-sm">პროდუქტი · {day}<select className={field} name="product" defaultValue={existing?.productId ?? ""} required>
          <option value="">აირჩიე პროდუქტი</option>{existing && !available && <option value={existing.productId} disabled>{existing.productId} · ამჟამად მიუწვდომელია</option>}
          {products.map(p => <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}</select></label>
        <label className="block text-sm">რატომ გამოარჩიე?<textarea className={field} name="reason" defaultValue={existing?.reason ?? ""} maxLength={200} required rows={2}/></label>
        <div className="flex flex-wrap gap-2"><button className={primary} name="intent" value="save">დღის პროდუქტის შენახვა</button>
          {existing && <button className={button} name="intent" value="remove" formNoValidate>გამორჩევის მოხსნა</button>}</div>
      </form>
      {days.length > 0 && <ul className="divide-y divide-line">{days.map(p => <li key={p.day} className="py-2 text-sm">
        <Link className="text-accent underline" href={"/admin/badges?day=" + p.day}>{p.day} · {index.byId.get(p.productId)?.name ?? p.productId}</Link>
        <p>{p.reason}</p><small>{p.actor}</small></li>)}</ul>}
    </section>
    <section className={panel}><h2 className="text-lg font-semibold">სეზონური არჩევანი</h2>
      <p>მთავარი გვერდის სეზონურ შერჩევაში მიუთითე პროდუქტები, სამუშაო და მოქმედების პერიოდი. გამოქვეყნების შემდეგ იგივე პროდუქტები მიიღებს ბეიჯს.</p>
      <Link href="/admin/homepage?section=seasonal" className="text-accent underline">სეზონური შერჩევის რედაქტირება</Link>
    </section>
    <section className={panel}><h2 className="text-lg font-semibold">ავტომატური ბეიჯები</h2><dl className="space-y-3 text-sm">
      <div><dt className="font-semibold">ახალი მაღაზიაში</dt><dd>პირველი დადასტურებული გამოქვეყნებიდან {NEW_DAYS} დღე.</dd></div>
      <div><dt className="font-semibold">ხშირად ყიდულობენ</dt><dd>კატეგორიაში მაქსიმუმ {FREQUENT_PER_CATEGORY} პროდუქტი, ბოლო 30 დღეში მინიმუმ {FREQUENT_MIN_ORDERS} სხვადასხვა გადახდილ და დადასტურებულ შეკვეთაში.</dd></div>
      <div><dt className="font-semibold">შენს მოდელს ერგება</dt><dd>არჩეულ ან შენახულ მოდელთან კატალოგში პირდაპირ მითითებული თავსებადობა.</dd></div>
    </dl></section>
  </div>;
}
export default function Page(props: PageProps<"/admin/badges">) { return <Suspense><Editor {...props}/></Suspense>; }
