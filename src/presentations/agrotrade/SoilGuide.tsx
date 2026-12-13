import { getSettings } from "@/lib/settings";
import { contactPresentation } from "@/lib/contact-presentation";
import { DecisionFeedback } from "@/components/analytics/DecisionFeedback";
import { getIndex } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { plotExamples } from "./plot-offers";
import { storeSpeech } from "@/lib/catalog/store-speech";
import Link from "next/link";
import { Listing } from "@/components/Listing";
import { ProductGrid } from "@/components/ProductGrid";
import { PlotResults } from "./PlotResults";
import type { DecisionTask, TaskScope } from "@/lib/decisions/tasks";
import type { SearchParams } from "@/lib/catalog/filters";
import { PlotForm } from "./PlotForm";
import { guidePath as path, initialPlot, limits, plotFacts, readPlot, recommend, validatePlot } from "./soil";
import css from "./soil.module.css";

export async function SoilGuide({ task, products, groups, searchParams, guide }: TaskScope & {
  guide:boolean; task: DecisionTask; searchParams: Promise<SearchParams>;
}) {
  const answers = guide ? null : readPlot(await searchParams);
  const models = plotFacts(products);
  const [{visible},files,{contact}]=await Promise.all([getIndex(),getAvailableMedia(),getSettings()]);
  const examples=guide ? plotExamples(visible,new Set(files),new Map(models.map(m=>[m.id,m.width]))) : [];
  const advice = answers && recommend(models,answers);
  const matches=advice?.matches;
  const byId = new Map(products.map(p=>[p.id,p]));
  const selected = matches?.map(m=>byId.get(m.id)!) ?? [];
  const unknown = models.filter(m=>m.width===null);
  const values = answers && limits(answers);
  const initial = answers && values ? answers : initialPlot;
  return <div className={css.guide}>
    <PlotForm guide={guide} contact={contactPresentation(contact)} examples={examples} expanded={!!answers} voiceReady={!!storeSpeech()?.configured} key={JSON.stringify(initial)} models={models} initial={initial}/>
    <nav className={css.links} aria-label="არჩევანის გზები">
      <Link href={path + "#task-products"}>ყველა მოტობლოკი ({products.length})</Link>
      <Link href="/choose">სხვა სამუშაო</Link>
      <Link href="/info/contact">მაღაზიასთან დაკავშირება</Link>
    </nav>
    {!guide && <><details className={css.checks}>
      <summary>რა გადავამოწმო ყიდვამდე?</summary>
      {task.questions.map(q=><p key={q.title}><strong>{q.title}</strong> {q.detail}</p>)}
      <p>{task.caution}</p>
      <Link href="/help">არჩევანის საერთო წესები</Link>
    </details>
    <section id="task-products" data-testid="task-products" aria-labelledby="task-products-title" className={css.results}>
      {answers && values && advice ? <>
        <PlotResults {...{products, advice, answers, values}}/>
        {unknown.length>0 && <details className={css.excluded}>
          <summary>სამუშაო სიგანე დასაზუსტებელია ({unknown.length})</summary>
          <p>ამ მოდელების სიგანეს ვაზუსტებთ. შერჩეულ სიაში ჯერ არ შეგვიტანია.</p>
          {unknown.map(m=>{const p=byId.get(m.id)!;return <Link key={p.id} href={"/p/"+p.slug}>{p.name}</Link>;})}
        </details>}
        {selected.length>0 && <div id="matched-list" className={css.matchList}><ProductGrid products={selected} prioritySpecs={["working_width_cm","working_depth_cm","weight_kg"]}/></div>}
      </> : <>
        <h2 id="task-products-title">ყველა მოტობლოკი</h2>
        {answers && <p role="alert">{validatePlot(answers).error}</p>}
        <Listing base={products} types={groups.map(g=>g.type)} pathname={path} searchParams={searchParams}/>
      </>}
      <nav className={css.links} aria-label="შერჩეული მოდელები">
        <Link href="/compare">ჩემი შედარება</Link><Link href="/saved">შენახული მოდელები</Link>
        <a href="#plot-guide">შერჩევაზე დაბრუნება</a>
      </nav>
    </section>
    {matches && <DecisionFeedback area="task" question="ეს შერჩევა დაგეხმარა?"/>}</>}
  </div>;
}
