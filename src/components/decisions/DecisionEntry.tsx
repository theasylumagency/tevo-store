"use client";

import Link from "next/link";
import { SearchIcon, ChevronIcon, CategoryIcon } from "@/components/StoreIcons";
import { useCatalogPanel } from "./CatalogPanelProvider";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { getDecisionTask } from "@/lib/decisions/tasks";
import type { PanelView } from "@/lib/decisions/mega-panel";
import ui from "@/components/storefront/foundation.module.css";
import css from "./mega-panel.module.css";

export function DecisionEntry({ tasks, brands }: {
  tasks: {id:string;title:string}[];
  brands: {id:string;name:string}[];
}) {
  const panel=useCatalogPanel();
  function launch(view:PanelView, task?:string, brand?:string) {
    panel?.openPanel(view,task,brand);
    void reportDecisionEvent(view==="work"?"mega_work":view==="equipment"?"mega_equipment":"mega_categories");
    const selected=getDecisionTask(task);if(selected)void reportDecisionEvent(selected.event);
  }
  return <section className={css.homeEntry} aria-labelledby="decision-entry-title" data-testid="decision-entry">
    <div><h2 id="decision-entry-title" className={ui.sectionTitle}>რა გჭირდება?</h2><p className={ui.lead}>დაიწყე იქიდან, რაც უკვე იცი.</p></div>
    <div className={css.homeGrid}>
      <div className={css.homeCard}>
        <span className={css.homeIcon}><SearchIcon size={22}/></span><h3>მოდელი ვიცი</h3><p>მოძებნე მოდელი, ნაწილი ან კოდი.</p>
        <form action="/search" method="get" className={css.modelSearch}><input name="q" aria-label="მოდელი ან ნაწილის კოდი" placeholder="მოდელი ან კოდი" required maxLength={120} className={css.input}/><button aria-label="მოდელის ძიება" type="submit"><SearchIcon size={20}/></button></form>
      </div>
      <div className={css.homeCard}>
        <span className={css.homeIcon}><CategoryIcon category="AGRI_MACHINERY" size={22}/></span><h3>სამუშაო მაქვს</h3><p>ტექნიკა და შესაძლო დანადგარები შენი საქმისთვის.</p>
        <div className={css.homeChips}>{tasks.map(t=>panel?<button type="button" key={t.id} className={css.chip} onClick={e=>{e.currentTarget.focus();launch("work",t.id);}}>{t.title}</button>:<Link key={t.id} href={"/choose/"+t.id} className={css.chip}>{t.title}</Link>)}</div>
        {panel?<button type="button" className={css.homeAction} data-testid="home-work" onClick={e=>{e.currentTarget.focus();launch("work");}}>ყველა სამუშაო<ChevronIcon size={16}/></button>:<Link href="/choose" className={css.homeAction}>ყველა სამუშაო<ChevronIcon size={16}/></Link>}
      </div>
      <div className={css.homeCard}>
        <span className={css.homeIcon}><CategoryIcon category="SPARE_PARTS_ACCESSORIES" size={22}/></span><h3>ტექნიკა მაქვს</h3><p>იპოვე ნაწილის კავშირი შენს ზუსტ მოდელთან.</p>
        <div className={css.homeChips}>{brands.map(b=><button key={b.id} type="button" disabled={!panel} className={css.chip} onClick={e=>{e.currentTarget.focus();launch("equipment",undefined,b.id);}}>{b.name}</button>)}</div>
        <button type="button" disabled={!panel} data-testid="home-equipment" className={css.homeAction} onClick={e=>{e.currentTarget.focus();launch("equipment");}}>ჩემი ტექნიკა<ChevronIcon size={16}/></button>
      </div>
      <div className={css.homeCard}>
        <span className={css.homeIcon} aria-hidden="true">?</span><h3>რჩევა მჭირდება</h3><p>გაურკვეველი მოდელი ან პირობები? შეგიძლია დაუკავშირდე მაღაზიას.</p>
        <Link href="/info/contact" className={css.homeAction}>დაკავშირება<ChevronIcon size={16}/></Link>
      </div>
    </div>
  </section>;
}
