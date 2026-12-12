import Link from "next/link";
import { Listing } from "@/components/Listing";
import { ProductGrid } from "@/components/ProductGrid";
import { comparisonHref } from "@/lib/choices/types";
import type { DecisionTask, TaskScope } from "@/lib/decisions/tasks";
import type { SearchParams } from "@/lib/catalog/filters";
import { PlotForm } from "./PlotForm";
import { initialPlot, limits, plotFacts, readPlot, selectPlot, soilTip, type Answers } from "./soil";
import css from "./soil.module.css";

const path = "/choose/soil";

function conditions(answers: Answers) {
  const rows = answers.plot === "rows";
  return [
    rows ? "რიგებს შორის" : "ღია ნაკვეთი",
    answers.width && ("სიგანე " + (rows ? "მაქს. " : "მინ. ") + answers.width + " სმ"),
    answers.depth && "სიღრმე მინ. " + answers.depth + " სმ",
    answers.budget && "ფასი მაქს. " + answers.budget + " ₾",
  ].filter(Boolean).join(" · ");
}

export async function SoilGuide({ task, products, groups, searchParams }: TaskScope & {
  task: DecisionTask; searchParams: Promise<SearchParams>;
}) {
  const answers = readPlot(await searchParams);
  const models = plotFacts(products);
  const matches = answers && selectPlot(models,answers);
  const byId = new Map(products.map(p=>[p.id,p]));
  const selected = matches?.map(m=>byId.get(m.id)!) ?? [];
  const firstThree = selected.slice(0,3);
  const unknown = models.filter(m=>m.width===null);
  const initial = answers && limits(answers) ? answers : initialPlot;
  const relax = answers && !selected.length ? (["budget","depth","width"] as const).map(key=>{
    const next = {...answers,[key]:""};
    const count = answers[key] && selectPlot(models,next)?.length;
    const label = {budget:"ფასის",depth:"სიღრმის",width:"სიგანის"}[key];
    return count ? <Link key={key} href={path+"?"+new URLSearchParams(next)+"#task-products"}>{label} შეზღუდვის მოხსნა ({count})</Link> : null;
  }) : null;
  return <div className={css.guide}>
    <PlotForm key={JSON.stringify(initial)} models={models} initial={initial}/>
    <nav className={css.links} aria-label="არჩევანის გზები">
      <Link href={path + "#task-products"}>ყველა მოტობლოკი ({products.length})</Link>
      <Link href="/choose">სხვა სამუშაო</Link>
      <Link href="/info/contact">მაღაზიასთან დაკავშირება</Link>
    </nav>
    <details className={css.checks}>
      <summary>რა გადავამოწმო ყიდვამდე?</summary>
      {task.questions.map(q=><p key={q.title}><strong>{q.title}</strong> {q.detail}</p>)}
      <p>{task.caution}</p>
      <Link href="/help">არჩევანის საერთო წესები</Link>
    </details>
    <section id="task-products" data-testid="task-products" aria-labelledby="task-products-title" className={css.results}>
      {answers && matches ? <>
        <h2 id="task-products-title">{selected.length ? selected.length+" მოდელი ამ მონაცემებით" : "ამ პირობებით მოდელი ვერ მოიძებნა"}</h2>
        <p className={css.summary}>{conditions(answers)}</p>
        {selected.length>0 && <p>{answers.width ? "სია იწყება შენს მითითებულ სიგანესთან ყველაზე ახლო მოდელებით." :
          answers.plot==="rows" ? "ჯერ ვიწრო სამუშაო სიგანის მოდელებს ხედავ." : "ჯერ ფართო სამუშაო სიგანის მოდელებს ხედავ."} {answers.depth && "სიღრმე კატალოგში მითითებული მაქსიმუმია."}</p>}
        {answers.soil!=="unknown" && <p>{soilTip[answers.soil]}</p>}
        <nav className={css.links} aria-label="შედეგების მართვა">
          {firstThree.length>1 && <Link className={css.compare} href={comparisonHref(firstThree.map(p=>p.id))}>
            {selected.length>3 ? "პირველი სამი მოდელის შედარება" : "მოდელების შედარება"}</Link>}
          <a href="#plot-guide">პირობების შეცვლა</a>
          {relax}
          <Link href={path+"#task-products"}>ყველას ნახვა</Link>
        </nav>
        {unknown.length>0 && <details className={css.excluded}>
          <summary>სამუშაო სიგანე დასაზუსტებელია ({unknown.length})</summary>
          <p>ეს მოდელები შერჩეულ სიაში არ შეგვიტანია.</p>
          {unknown.map(m=>{const p=byId.get(m.id)!;return <Link key={p.id} href={"/p/"+p.slug}>{p.name}</Link>;})}
        </details>}
        {selected.length>0 && <ProductGrid products={selected} prioritySpecs={["working_width_cm","working_depth_cm"]}/>}
      </> : <>
        <h2 id="task-products-title">ყველა მოტობლოკი</h2>
        {answers && <p role="alert">მითითებული რიცხვები გადაამოწმე და თავიდან სცადე.</p>}
        <Listing base={products} types={groups.map(g=>g.type)} pathname={path} searchParams={searchParams}/>
      </>}
      <nav className={css.links} aria-label="შერჩეული მოდელები">
        <Link href="/compare">ჩემი შედარება</Link><Link href="/saved">შენახული მოდელები</Link>
        <a href="#plot-guide">შერჩევაზე დაბრუნება</a>
      </nav>
    </section>
  </div>;
}
