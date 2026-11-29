import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { catalogRole } from "@/lib/auth/admin";
import { readWorkdesk } from "@/lib/admin/workdesk";
import { requestTime } from "@/lib/homepage/cache";
import { scopes } from "@/lib/voice/model";
import { AdminIcon, type AdminSymbol } from "@/components/admin/AdminIcon";
import { dateText } from "./catalog/format";

export const metadata = { title: "სამუშაო სივრცე" };
type Task = { label: string; detail: string; href: string; icon: AdminSymbol; count: number };
const today = new Intl.DateTimeFormat("ka-GE", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tbilisi" });

function TaskList({ title, tasks }: { title: string; tasks: Task[] }) {
  if (!tasks.length) return null;
  return <section className="desk-panel"><h2>{title}</h2><ul>
    {tasks.map(task => <li key={task.href}><Link href={task.href} prefetch={false} className="desk-row">
      <span className="desk-symbol"><AdminIcon name={task.icon}/></span>
      <span className="desk-label"><strong>{task.label}</strong><small>{task.detail}</small></span>
      <span className="desk-count">{task.count}</span>
    </Link></li>)}
  </ul></section>;
}

async function Desk({ searchParams }: PageProps<"/admin">) {
  const role = await catalogRole();
  if (!role) redirect("/admin/login?next=/admin");
  const sp = await searchParams;
  // Existing order bookmarks used /admin?q=… or /admin?status=….
  if (role === "admin" && (sp.q !== undefined || sp.status !== undefined)) {
    const filters = new URLSearchParams();
    for (const key of ["q", "status"]) if (typeof sp[key] === "string") filters.set(key, sp[key]);
    redirect("/admin/orders?" + filters);
  }
  const now = await requestTime();
  const { commercial, drafts, voice } = await readWorkdesk(role, now);
  const buyerTasks: Task[] = commercial ? [
    { label: "ახალი მოთხოვნები", detail: "გადაამოწმე მყიდველის შეკითხვა და პირობები.", count: commercial.newRequests,
      href: "/admin/requests?status=new", icon: "requests" },
    { label: "პასუხის მოსამზადებელი მოთხოვნები", detail: "გააგრძელე განხილვა და უპასუხე მყიდველს.", count: commercial.underReview,
      href: "/admin/requests?status=in_review", icon: "requests" },
    { label: "ახალი შეკვეთები", detail: "გადაამოწმე შეკვეთის დეტალები და დაადასტურე მიღება.", count: commercial.newOrders,
      href: "/admin/orders?status=new", icon: "orders" },
  ] : [];
  const editorial: Task[] = voice.map(group => ({
    label: group.status === "failed" ? "აღწერები ვერ მომზადდა" : group.scope === "audition" ? "ხმის ნიმუშები დასამტკიცებლად" :
      group.status === "approved" ? "აღწერები გამოსაქვეყნებლად" : "აღწერები გადასახედად",
    detail: scopes[group.scope] + " · " + dateText(group.createdAt),
    href: "/admin/voice/" + group.id + "?filter=" + group.status, icon: "voice", count: group.total,
  }));
  if (drafts) editorial.push({ label: "პროდუქტის მონახაზები", detail: "შეამოწმე კატალოგში შენახული ცვლილებები.",
    count: drafts, href: "/admin/catalog?status=draft", icon: "catalog" });
  const buyers = buyerTasks.filter(task => task.count > 0);
  const alert = commercial?.campaignErrors[0];
  const shortcuts: { href: string; label: string; icon: AdminSymbol }[] = [
    { href: "/admin/catalog", label: "პროდუქტის მოძებნა", icon: "catalog" },
    { href: "/admin/voice", label: "აღწერებზე მუშაობა", icon: "voice" },
  ];
  if (role === "admin") shortcuts.push(
    { href: "/admin/homepage", label: "მთავარი გვერდის რედაქტირება", icon: "homepage" },
    { href: "/admin/pricing/history", label: "ფასების ისტორიის ნახვა", icon: "history" },
  );
  return <div className="desk">
    <header className="desk-heading"><h1>სამუშაო სივრცე</h1>
      <div className="desk-tools"><time dateTime={new Date(now).toISOString()}><AdminIcon name="calendar"/>{today.format(now)}</time>
        <form action="/admin" method="get"><button className="desk-refresh">განახლება</button></form>
      </div></header>
    <div className="desk-columns"><div className="desk-queue">
      <h2 className="desk-section-title">რას სჭირდება ყურადღება</h2>
      {alert && <section className="desk-alert"><AdminIcon name="alert"/><div><h3>კამპანიის ნაცვლად ძირითადი გვერდი ჩანს</h3>
        <p>{alert}</p><Link href="/admin/homepage">კამპანიის შემოწმება</Link></div></section>}
      <TaskList title="მყიდველები და შეკვეთები" tasks={buyers}/>
      <TaskList title="სარედაქციო სამუშაო" tasks={editorial}/>
      {!alert && !buyers.length && !editorial.length && <div className="desk-empty"><span className="desk-symbol"><AdminIcon name="check"/></span>
        <p>ამჟამად გადასახედი დავალებები არ არის.</p></div>}
    </div><section className="desk-shortcuts"><h2 className="desk-section-title">ხშირი მოქმედებები</h2><ul>
      {shortcuts.map(s => <li key={s.href}><Link href={s.href} prefetch={false}><AdminIcon name={s.icon}/>{s.label}</Link></li>)}
    </ul></section></div>
  </div>;
}
export default function Page(props: PageProps<"/admin">) { return <Suspense fallback={<p role="status">იტვირთება…</p>}><Desk {...props}/></Suspense>; }
