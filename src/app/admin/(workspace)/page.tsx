import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/auth/admin";
import { readWorkdesk } from "@/lib/admin/workdesk";
import { requestTime } from "@/lib/homepage/cache";
import { scopes } from "@/lib/voice/model";
import { AdminIcon, type AdminSymbol } from "@/components/admin/AdminIcon";
import { dateText } from "./catalog/format";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata = { title: "სამუშაო სივრცე" };
type Run = { href: string; detail: string; count: number };
type Task = { label: string; detail: string; href: string; icon: AdminSymbol; count: number; runs?: Run[] };
const today = new Intl.DateTimeFormat("ka-GE", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tbilisi" });
const hour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Tbilisi" });

function greeting(now: number, name?: string) {
  const h = Number(hour.format(now));
  const hello = h < 5 ? "ღამე მშვიდობისა" : h < 12 ? "დილა მშვიდობისა" : h < 18 ? "გამარჯობა" : "საღამო მშვიდობისა";
  return name ? hello + ", " + name : hello;
}

function TaskRow({ task }: { task: Task }) {
  const inner = <>
    <span className="desk-symbol"><AdminIcon name={task.icon}/></span>
    <span className="desk-label"><strong>{task.label}</strong><small>{task.detail}</small></span>
    <span className="desk-count">{task.count}</span>
    <span className="desk-chevron"><AdminIcon name="chevron" size={18}/></span>
  </>;
  // Several batches of the same kind collapse into one line that opens into the list.
  if (task.runs && task.runs.length > 1) return <details className="desk-group">
    <summary className="desk-row">{inner}</summary>
    <ul className="desk-sub">{task.runs.map(run => <li key={run.href}><Link href={run.href} prefetch={false}>
      <span>{run.detail}</span><b>{run.count}</b></Link></li>)}</ul>
  </details>;
  return <Link href={task.runs?.[0]?.href ?? task.href} prefetch={false} className="desk-row">{inner}</Link>;
}

function TaskList({ title, tasks }: { title: string; tasks: Task[] }) {
  if (!tasks.length) return null;
  return <section className="desk-panel"><h3>{title}</h3><ul>
    {tasks.map(task => <li key={task.label}><TaskRow task={task}/></li>)}
  </ul></section>;
}

const plural = (n: number, word: string) => n + " " + word;

async function Desk({ searchParams }: PageProps<"/admin">) {
  const actor = await currentStaff();
  if (!actor) redirect("/admin/login?next=/admin");
  const role = actor.role;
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
    { label: "ახალი შეკვეთები", detail: "გადაამოწმე შეკვეთის დეტალები და დაადასტურე მიღება.", count: commercial.newOrders,
      href: "/admin/orders?status=new", icon: "orders" },
    { label: "ახალი მოთხოვნები", detail: "გადაამოწმე მყიდველის შეკითხვა და პირობები.", count: commercial.newRequests,
      href: "/admin/requests?status=new", icon: "requests" },
    { label: "პასუხის მოსამზადებელი მოთხოვნები", detail: "გააგრძელე განხილვა და უპასუხე მყიდველს.", count: commercial.underReview,
      href: "/admin/requests?status=in_review", icon: "requests" },
  ] : [];
  const editorial: Task[] = [];
  for (const group of voice) {
    const label = group.status === "failed" ? "აღწერები ვერ მომზადდა" : group.scope === "audition" ? "ხმის ნიმუშები დასამტკიცებლად" :
      group.status === "approved" ? "აღწერები გამოსაქვეყნებლად" : "აღწერები გადასახედად";
    const run = { href: "/admin/voice/" + group.id + "?filter=" + group.status, count: group.total,
      detail: scopes[group.scope] + " · " + dateText(group.createdAt) };
    const task = editorial.find(t => t.label === label);
    if (task) { task.count += run.count; task.runs!.push(run); }
    else editorial.push({ label, detail: run.detail, href: run.href, icon: "voice", count: run.count, runs: [run] });
  }
  for (const task of editorial) if (task.runs!.length > 1)
    task.detail = plural(task.runs!.length, "ჯგუფი") + " · ბოლო " + task.runs![0].detail.split(" · ").pop();
  if (drafts) editorial.push({ label: "პროდუქტის მონახაზები", detail: "შეამოწმე კატალოგში შენახული ცვლილებები.",
    count: drafts, href: "/admin/catalog?status=draft", icon: "catalog" });
  const buyers = buyerTasks.filter(task => task.count > 0);
  const alert = commercial?.campaignErrors[0];
  const shortcuts: { href: string; label: string; icon: AdminSymbol; external?: boolean }[] = [
    { href: "/admin/catalog", label: "პროდუქტის მოძებნა", icon: "search" },
    { href: "/admin/voice", label: "აღწერებზე მუშაობა", icon: "voice" },
  ];
  if (role === "admin") shortcuts.push(
    { href: "/admin/homepage", label: "მთავარი გვერდის რედაქტირება", icon: "homepage" },
    { href: "/admin/pricing/history", label: "ფასების ისტორიის ნახვა", icon: "history" },
  );
  shortcuts.push({ href: "/", label: "მაღაზიის ნახვა", icon: "external", external: true });
  const name = actor.id ? actor.label.split(" (")[0].split(" ")[0] : undefined;
  return <div className="desk">
    <header className="desk-heading"><div><h1>სამუშაო სივრცე</h1>
      <p>{greeting(now, name)} · <time dateTime={new Date(now).toISOString()}>{today.format(now)}</time></p></div>
      <form action="/admin" method="get"><button className="desk-refresh"><AdminIcon name="history" size={16}/>განახლება</button></form>
    </header>
    <div className="desk-columns"><div className="desk-queue">
      <h2 className="desk-section-title">რას სჭირდება ყურადღება</h2>
      {alert && <section className="desk-alert"><AdminIcon name="alert"/><div><h3>კამპანიის ნაცვლად ძირითადი გვერდი ჩანს</h3>
        <p>{alert}</p><Link href="/admin/homepage">კამპანიის შემოწმება</Link></div></section>}
      <TaskList title="მყიდველები და შეკვეთები" tasks={buyers}/>
      <TaskList title="სარედაქციო სამუშაო" tasks={editorial}/>
      {!alert && !buyers.length && !editorial.length && <div className="desk-empty"><span className="desk-symbol"><AdminIcon name="check"/></span>
        <p>ამჟამად გადასახედი დავალებები არ არის.</p></div>}
    </div><section className="desk-shortcuts"><h2 className="desk-section-title">ხშირი მოქმედებები</h2><ul>
      {shortcuts.map(s => <li key={s.href}>{s.external
        ? <a href={s.href} target="_blank" rel="noopener"><AdminIcon name={s.icon}/>{s.label}<span className="sr-only"> (ახალ ჩანართში)</span></a>
        : <Link href={s.href} prefetch={false}><AdminIcon name={s.icon}/>{s.label}</Link>}</li>)}
    </ul></section></div>
  </div>;
}
export default function Page(props: PageProps<"/admin">) { return <Suspense fallback={<AdminLoading/>}><Desk {...props}/></Suspense>; }
