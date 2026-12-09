import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/auth/admin";
import { roleName, staffDirectory } from "@/lib/auth/staff";
import { TeamForm } from "./TeamForm";

const dates = new Intl.DateTimeFormat("ka-GE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tbilisi" });
async function Team() {
  const actor = await currentStaff();
  if (!actor) redirect("/admin/login?next=/admin/team");
  if (actor.role !== "admin") redirect("/admin");
  const { members, events, checkedAt, owner } = await staffDirectory();
  const names = new Map(members.map(m => [m.id, m.name + " (" + m.email + ")"]));
  return <div className="desk team"><header className="desk-heading"><h1>თანამშრომლები</h1></header>
    <section><h2>{actor.id ? "თანამშრომლის მოწვევა" : "შექმენი შენი ადმინისტრატორის ანგარიში"}</h2>
      {!actor.id && <p>ამის შემდეგ ყველა თანამშრომელი პირადი ელფოსტითა და პაროლით შევა. საერთო პაროლები და ძველი სესიები გაუქმდება.</p>}
      <TeamForm key={actor.id ?? "first"}><input type="hidden" name="action" value={actor.id ? "create" : "bootstrap"}/>
        <label>სახელი და გვარი<input name="name" required maxLength={100} autoComplete="name"/></label>
        <label>ელფოსტა<input name="email" type="email" required autoComplete="off" maxLength={254}/></label>
        {actor.id ? <label>როლი<select name="role"><option value="editor">რედაქტორი</option><option value="admin">ადმინისტრატორი</option></select></label>
          : <label>პაროლი (მინიმუმ 12 სიმბოლო)<input type="password" name="password" minLength={12} maxLength={128} required autoComplete="new-password"/></label>}
        <button>{actor.id ? "მოწვევის ბმულის შექმნა" : "ჩემი ანგარიშის შექმნა"}</button>
      </TeamForm>
    </section>
    {members.length > 0 && <section><h2>გუნდი</h2><ul>{members.map(m => <li key={m.id}>
      <strong>{m.name}</strong> · {m.email}<p>{roleName(m.role)} · {m.status === "active" ? "აქტიურია" : m.status === "disabled" ? "წვდომა გაუქმებულია" :
        m.expires && m.expires.getTime() <= checkedAt ? "მოწვევის ვადა გავიდა" : "მოწვეულია"}</p>
      {m.status === "active" && <TeamForm><input type="hidden" name="action" value="delivery"/><input type="hidden" name="id" value={m.id}/>
        <label>მიწოდების სამუშაო ელფოსტა<input name="deliveryEmail" type="email" defaultValue={m.deliveryEmail??""} placeholder={m.email}/></label>
        <label>მიწოდების შეტყობინებები<select name="deliveryMode" defaultValue={m.deliveryMode}><option value="exceptions">მხოლოდ გამონაკლისები</option><option value="all">ყველა მოვლენა</option><option value="off">გამორთული</option></select></label>
        {m.role==="admin" && (m.id===owner ? <p>მიწოდების პასუხისმგებელი ადმინისტრატორი</p> : <label><input type="checkbox" name="owner"/> მიწოდების პასუხისმგებლობის გადაცემა</label>)}
        <button>შენახვა</button></TeamForm>}
      <TeamForm><input type="hidden" name="id" value={m.id}/><input type="hidden" name="version" value={m.version}/>
        <label>წვდომის მართვა<select name="action" required defaultValue=""><option value="" disabled>აირჩიე მოქმედება</option>
          {m.status === "active" && <option value={m.role === "admin" ? "editor" : "admin"}>როლის შეცვლა · {roleName(m.role === "admin" ? "editor" : "admin")}</option>}
          <option value="invite">{m.status === "active" ? "პაროლის განულება და ახალი მოწვევა" : "ახალი მოწვევა"}</option>
          {m.status !== "disabled" && <option value="disable">წვდომის გაუქმება</option>}
        </select></label><button>შესრულება</button>
      </TeamForm>
    </li>)}</ul></section>}
    {events.length > 0 && <section><h2>წვდომის ცვლილებების ისტორია</h2><ul>{events.map(e => <li key={e.id}>
      <time>{dates.format(e.at)}</time> · {names.get(e.actorId)} · {e.description} · {names.get(e.targetId)}
    </li>)}</ul></section>}
  </div>;
}
export default function TeamPage() { return <Suspense><Team/></Suspense>; }
