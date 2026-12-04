"use client";

import Link from "next/link";
import { SearchIcon, ChevronIcon, CategoryIcon } from "@/components/StoreIcons";
import { useCatalogPanel } from "./CatalogPanelProvider";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { getDecisionTask } from "@/lib/decisions/tasks";
import type { ContactPresentation } from "@/lib/contact-presentation";
import type { PanelView } from "@/lib/decisions/mega-panel";
import ui from "@/components/storefront/foundation.module.css";
import css from "./mega-panel.module.css";

const rodoTaskLabels: Record<string,string> = { soil: "ნიადაგი", grass: "თიბვა", water: "წყალი", spray: "შეწამვლა", power: "ენერგია" };
export function DecisionEntry({ tasks, brands, contact, appearance = "standard" }: {
  contact: ContactPresentation;
  appearance?: "standard" | "lab" | "rodo";
  tasks: {id:string;title:string}[];
  brands: {id:string;name:string}[];
}) {
  const panel=useCatalogPanel();
  function launch(view:PanelView, task?:string, brand?:string) {
    panel?.openPanel(view,task,brand);
    void reportDecisionEvent(view==="work"?"mega_work":view==="equipment"?"mega_equipment":"mega_categories");
    const selected=getDecisionTask(task);if(selected)void reportDecisionEvent(selected.event);
  }
  const rodo = appearance === "rodo";
  const lab = appearance !== "standard";
  return <section className={css.homeEntry} aria-labelledby="decision-entry-title" data-testid="decision-entry" data-home-paths={lab ? appearance : undefined}>
    {lab ? <div><h2 id="decision-entry-title" className={ui.sectionTitle}>{rodo ? "ან დაიწყე შენი საქმიდან." : "სხვა გზებიც არსებობს."}</h2>{!rodo && <p className={ui.lead}>შენი საქმე, შენი ტემპი.</p>}</div>
      : <div><h2 id="decision-entry-title" className={ui.sectionTitle}>რა გჭირდება?</h2><p className={ui.lead}>დაიწყე იქიდან, რაც უკვე იცი.</p></div>}
    <div className={css.homeGrid} data-contact={rodo || !!(contact.phone||contact.email)} data-lab-path-grid={lab ? "" : undefined}>
      {!lab && <div className={css.homeCard}>
        <span className={css.homeIcon}><SearchIcon size={22}/></span><h3>მოდელი ვიცი</h3><p>მოძებნე მოდელი, ნაწილი ან კოდი.</p>
        <form action="/search" method="get" className={css.modelSearch}><input name="q" aria-label="მოდელი ან ნაწილის კოდი" placeholder="მოდელი ან კოდი" required maxLength={120} className={css.input}/><button aria-label="მოდელის ძიება" type="submit"><SearchIcon size={20}/></button></form>
      </div>}
      <div className={css.homeCard}>
        <span className={css.homeIcon}><CategoryIcon category="AGRI_MACHINERY" size={22}/></span><h3>სამუშაო მაქვს</h3><p>ტექნიკა და შესაძლო დანადგარები შენი საქმისთვის.</p>
        <div className={css.homeChips} data-home-path-shortcuts="">{tasks.map(t=>panel?<button type="button" key={t.id} className={css.chip} aria-label={t.title} title={t.title} onClick={e=>{e.currentTarget.focus();launch("work",t.id);}}>{rodo ? rodoTaskLabels[t.id] ?? t.title : t.title}</button>:<Link key={t.id} href={"/choose/"+t.id} className={css.chip} aria-label={t.title} title={t.title}>{rodo ? rodoTaskLabels[t.id] ?? t.title : t.title}</Link>)}</div>
        {panel?<button type="button" className={css.homeAction} data-home-path-action="" data-testid="home-work" onClick={e=>{e.currentTarget.focus();launch("work");}}>ყველა სამუშაო<ChevronIcon size={16}/></button>:<Link href="/choose" className={css.homeAction} data-home-path-action="">ყველა სამუშაო<ChevronIcon size={16}/></Link>}
      </div>
      <div className={css.homeCard}>
        <span className={css.homeIcon}><CategoryIcon category="SPARE_PARTS_ACCESSORIES" size={22}/></span><h3>ტექნიკა მაქვს</h3><p>იპოვე ნაწილის კავშირი შენს ზუსტ მოდელთან.</p>
        <div className={css.homeChips} data-home-path-shortcuts="">{brands.map(b=><button key={b.id} type="button" disabled={!panel} className={css.chip} onClick={e=>{e.currentTarget.focus();launch("equipment",undefined,b.id);}}>{b.name}</button>)}</div>
        <button type="button" disabled={!panel} data-testid="home-equipment" className={css.homeAction} data-home-path-action="" onClick={e=>{e.currentTarget.focus();launch("equipment");}}>ჩემი ტექნიკა<ChevronIcon size={16}/></button>
      </div>
      {lab && <div className={css.homeCard}><span className={css.homeIcon} aria-hidden="true">↗</span><h3>{rodo ? "ვარჩევ ტექნიკას" : "აღმოჩენა"}</h3><p>{rodo ? "რა უნდა გაითვალისწინო, სანამ იყიდი." : "სამუშაოს სხვადასხვა შესაძლებლობა და კითხვები, რომლებიც არჩევაში გამოგადგება."}</p><Link href="/choose" className={css.homeAction} data-home-path-action="">{rodo ? "არჩევის გზები" : "გაეცანი გზებს"}<ChevronIcon size={16}/></Link></div>}
      {(contact.phone||contact.email||rodo)&&<div className={css.homeCard} data-testid={contact.phone||contact.email ? "home-contact" : undefined}>
        <span className={css.homeIcon} aria-hidden="true">?</span><h3>რჩევა მჭირდება</h3><p>{rodo ? "შერჩევაში დახმარება და კონტაქტი." : contact.hours||"დაუკავშირდი მაღაზიას."}</p>
        {contact.phone&&<a href={contact.phone.href} className={css.homeAction} data-home-path-action="">{rodo ? "დარეკე" : contact.phone.label}<ChevronIcon size={16}/></a>}
        {rodo && !contact.phone && !contact.email && <Link href="/info/contact" className={css.homeAction} data-home-path-action="">კონტაქტი<ChevronIcon size={16}/></Link>}
        {contact.email&&<a href={contact.email.href} className={css.homeAction} data-home-path-action="">{contact.phone?"ელფოსტით დაკავშირება":contact.email.label}<ChevronIcon size={16}/></a>}
      </div>}
    </div>
  </section>;
}
