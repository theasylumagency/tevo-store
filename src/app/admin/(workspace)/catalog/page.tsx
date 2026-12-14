import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireCatalogRole } from "@/lib/auth/admin";
import { automaticCatalog } from "@/lib/khidi/agrotrade";
import { adminCatalog } from "@/lib/catalog/editorial";
import { salePrice } from "@/lib/catalog/sale-model";
import { isShowcaseCatalog } from "@/lib/catalog/types";
import { readPairedShowcase, readPairedCanonicalCatalog } from "@/lib/khidi/showcase";
import { compareCanonicalCatalog } from "@/lib/khidi/catalog-readiness";
import { getAvailableMedia } from "@/lib/media";
import { CatalogInputError } from "@/lib/catalog/publication";
import { activateShowcaseAction, importAction } from "@/app/actions/catalog";
import { button, field } from "./styles";
import { priceText, stockText } from "./format";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata = { title: "კატალოგის მართვა", robots: { index: false, follow: false } };

async function CatalogList({ searchParams }: PageProps<"/admin/catalog">) {
  await connection();
  const role = await requireCatalogRole();
  const [{ row, edits, checkedAt }, sp] = await Promise.all([adminCatalog(), searchParams]);
  const showcase = isShowcaseCatalog(row.published);
  let candidate: Awaited<ReturnType<typeof readPairedShowcase>> | undefined;
  let previewError: string | undefined;
  if (!automaticCatalog() && role === "admin" && sp.showcase === "preview") {
    try { candidate = await readPairedShowcase(); }
    catch (error) { previewError = error instanceof CatalogInputError ? error.message : "ხიდის კატალოგის წაკითხვა ვერ მოხერხდა."; }
  }
  let canonical: ReturnType<typeof compareCanonicalCatalog> | undefined;
  let canonicalAt: string | undefined;
  let canonicalError: string | undefined;
  if (role === "admin" && sp.canonical === "preview") {
    try {
      const [result, files] = await Promise.all([readPairedCanonicalCatalog(), getAvailableMedia()]);
      canonical = compareCanonicalCatalog(row.source, result.input.source, new Set(files));
      canonicalAt = result.input.source.generated_at;
    } catch (error) {
      canonicalError = error instanceof CatalogInputError ? error.message : "ხიდის სრული კატალოგის წაკითხვა ვერ მოხერხდა.";
    }
  }
  const pendingPhotos = row.source.products.filter(p => p.visible && p.photo_selection_pending);
  const currentIds = new Set(row.published.products.filter(p => p.visible).map(p => p.id));
  const nextIds = new Set(candidate?.input.source.products.map(p => p.id));
  const removed = candidate ? row.published.products.filter(p => p.visible && !nextIds.has(p.id)) : [];
  const q = typeof sp.q === "string" ? sp.q.trim().toLocaleLowerCase().slice(0, 100) : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const rows = row.published.products.filter(p => {
    if (status === "in-stock" && !(p.availability.available_to_sell && p.availability.available_to_sell > 0)) return false;
    const sale = row.saleWindows[p.id];
    if (status === "sales" && (!sale || sale.end <= checkedAt)) return false;
    const draft = edits.get(p.id)?.draft;
    if ((status === "draft" && !draft) || (status === "visible" && !p.visible) || (status === "hidden" && p.visible)) return false;
    return !q || [p.name, p.id, p.model, ...Object.values(p.codes), draft?.name].some(v => v?.toLowerCase().includes(q));
  });
  const pages = Math.max(1, Math.ceil(rows.length / 30));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const pageLink = (n: number) => "/admin/catalog?" + new URLSearchParams({ q, status, page: String(n) });
  return <div className="mx-auto max-w-5xl space-y-5">
    <header className="page-head"><div><h1>პროდუქტების მართვა</h1><p>მოძებნე პროდუქტი სახელით, SKU-ით ან მოდელით. ცვლილება ჯერ მონახაზად ინახება.</p></div></header>
    {typeof sp.error === "string" && <p role="alert" className="text-warn">{sp.error}</p>}
    {sp.imported && <p role="status" className="text-accent">კატალოგი წყაროსთან სინქრონიზებულია.</p>}
    {role === "admin" && <details open={sp.showcase === "preview" || sp.canonical === "preview" || !!sp.imported} className="rounded-card border border-line bg-surface p-4">
      <summary className="cursor-pointer font-medium">კატალოგის წყარო</summary>
      <p className="mt-2 text-sm">{showcase ? "მოქმედი წყარო · ხიდის კატალოგი" : row.source.source.kind === "legacy_woocommerce_export" ? "მოქმედი წყარო · ძველი კატალოგი" : "მოქმედი წყარო · კატალოგის იმპორტი"}</p>
      {pendingPhotos.length > 0 && <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-warn">ფოტოების განახლება მიმდინარეობს · {pendingPhotos.length}</summary>
        <p className="mt-2 text-ink-2">ახალი ფოტოები სრულად გადმოტანისა და შემოწმების შემდეგ გამოჩნდება.</p>
        <ul className="mt-2 space-y-1 pl-4">{pendingPhotos.map(p => <li key={p.id}><Link className="underline" href={"/admin/catalog/" + p.id}>{p.name}</Link> · {p.id}</li>)}</ul>
      </details>}
      {automaticCatalog() ? <Link prefetch={false} className="mt-2 inline-block underline" href="/admin/settings/khidi">კავშირის შემოწმება და კატალოგის ავტომატური განახლება</Link>
        : <Link prefetch={false} className="mt-2 inline-block underline" href="/admin/catalog?showcase=preview">ხიდის სატესტო კატალოგის შედარება</Link>}
      {previewError && <p role="alert">{previewError}</p>}
      {candidate && <form action={activateShowcaseAction} className="mt-3 space-y-2">
        <p>ვიტრინაზე ჩანს {currentIds.size} · ხიდიდან გამოჩნდება {nextIds.size} · დაემატება {[...nextIds].filter(id => !currentIds.has(id)).length} · ამოიღება {removed.length}</p>
        {removed.length > 0 && <details><summary>ამოსაღები პროდუქტები</summary><ul>{removed.map(p => <li key={p.id}>{p.name} · {p.id}</li>)}</ul></details>}
        <p>დადებითი ონლაინ ნაშთი აქვს {candidate.input.source.products.filter(p => (p.availability.available_to_sell ?? 0) > 0).length} პროდუქტს.</p>
        <input type="hidden" name="digest" value={candidate.input.digest}/>
        <input type="hidden" name="version" value={row.published.generated_at}/>
        <input type="hidden" name="binding" value={candidate.binding}/>
        <button disabled={!nextIds.size} className={button}>{showcase ? "შედარებული ვერსიის განახლება" : "ვიტრინის ხიდზე გადაყვანა"}</button>
      </form>}
      <section className="mt-4 space-y-3 border-t border-line pt-4">
        <h2 className="font-medium">სრული კატალოგისთვის მზადყოფნა</h2>
        <p className="text-sm text-ink-2">შედარება მხოლოდ წაკითხვის რეჟიმშია. მაღაზიის მოქმედ კატალოგს, ფასებსა და შეკვეთებს არ ცვლის.</p>
        <Link prefetch={false} className="inline-block underline" href="/admin/catalog?canonical=preview">სრული კატალოგის შედარება</Link>
        {canonicalError && <p role="alert" className="text-warn">{canonicalError}</p>}
        {canonical && <div className="space-y-3 text-sm">
          <p className="text-ink-2">წყაროს ვერსია: {canonicalAt}</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ["მოქმედი", canonical.activeCount],
              ["ისტორიული წყაროდან", canonical.legacyCount],
              ["კანონიკური მოქმედი", canonical.activeCanonicalCount],
              ["კანონიკურად გადაყვანილი სულ", canonical.activatedCount],
              ["გადაყვანილი, დროებით მოხსნილი", canonical.activatedUnavailable],
              ["სრულ წყაროში", canonical.canonicalCount],
              ["ხიდში ახლად შექმნილი", canonical.nativeCount],
              ["რჩება", canonical.retainedCount],
              ["სრულ წყაროში ჯერ არ არის", canonical.absent.length],
              ["დაემატებოდა", canonical.added.length],
              ["ადგილობრივი მთავარი ფოტო აკლია", canonical.missingMain.length],
              ["ფოტოების მიწოდების გეგმა აკლია", canonical.missingDeliveryPlan.length],
              ["მისამართების კონფლიქტი", canonical.slugConflicts.length],
            ].map(([label, count]) => <div key={label} className="rounded-card border border-line p-3"><dt>{label}</dt><dd className="mt-1 text-xl font-bold">{count}</dd></div>)}
          </dl>
          {canonical.canonicalCount === 0 && <p role="status" className="text-warn">სრული წყარო ცარიელია. მოქმედი ვიტრინა უცვლელია.</p>}
          {([
            ["სრულ კატალოგში არ მოხვდა", canonical.absent],
            ["ახალი სრული წყაროსთვის", canonical.added],
            ["ფასი არ არის", canonical.missingPrice],
            ["მარაგი დასადასტურებელია", canonical.stockUnconfirmed],
            ["მთავარი ფოტო ადგილობრივად მიუწვდომელია", canonical.missingMain],
            ["კანონიკური ფოტოების მიწოდების გეგმა აკლია", canonical.missingDeliveryPlan],
            ["მისამართი სხვა მოქმედ პროდუქტს ეკუთვნის", canonical.slugConflicts],
          ] as const).map(([label, items]) => <details key={label}><summary className="cursor-pointer">{label} · {items.length}</summary>
            <ul className="mt-2 space-y-1 pl-4">{items.map(p => <li key={p.id}>{p.name} · {p.id}</li>)}</ul>
          </details>)}
          <details><summary className="cursor-pointer">წყაროს ფასის ცვლილებები · {canonical.changedPrices.length}</summary>
            <ul className="mt-2 space-y-1 pl-4">{canonical.changedPrices.map(p => <li key={p.id}>{p.name} · {priceText(p.before)} → {priceText(p.after)}</li>)}</ul>
          </details>
          <details><summary className="cursor-pointer">პროდუქტის მისამართის ცვლილებები · {canonical.changedSlugs.length}</summary>
            <ul className="mt-2 space-y-1 pl-4">{canonical.changedSlugs.map(p => <li key={p.id}>{p.name} · {p.before} → {p.slug}</li>)}</ul>
          </details>
          <details><summary className="cursor-pointer">ადგილობრივ ინდექსში არმყოფი ფოტოები · {canonical.missingMedia.length}</summary>
            <ul className="mt-2 space-y-1 break-all pl-4">{canonical.missingMedia.map(file => <li key={file}>{file}</li>)}</ul>
          </details>
          <p className="text-ink-2">შედარებულია წყაროს ფასები, მაღაზიის დანამატებისა და აქციების გარეშე. არმყოფი პროდუქტის მიზეზი შეიძლება იყოს READY, გამოქვეყნების ან კონტენტის მოთხოვნა. ფოტოების სია ეყრდნობა მაღაზიის ადგილობრივ ინდექსს.</p>
        </div>}
      </section>
      {automaticCatalog() ? <p className="mt-3 text-sm text-ink-2">კავშირის დამტკიცების შემდეგ კატალოგი და ხელმისაწვდომობა ავტომატურად განახლდება. მაღაზიის საკუთარი ტექსტები, დანამატები და მონახაზები შენარჩუნდება.</p>
        : <form action={importAction} className="mt-3 space-y-2">
        <p className="text-sm text-ink-2">იმპორტის შემდეგ მაღაზიის საკუთარი ტექსტები, დანამატები და მონახაზები შენარჩუნდება.</p>
        <button className={button}>იმპორტის გაშვება</button>
      </form>}
    </details>}
    <form className="flex flex-wrap items-end gap-2">
      <label className="min-w-48 flex-1 text-sm">ძიება<input name="q" defaultValue={q} placeholder="სახელი, SKU ან მოდელი" className={field}/></label>
      <label className="text-sm">მდგომარეობა<select name="status" defaultValue={status} className={field}>
        <option value="">ყველა</option><option value="draft">მონახაზით</option><option value="visible">საიტზე ჩანს</option>
        <option value="in-stock">დადასტურებული დადებითი ნაშთით</option><option value="sales">მაღაზიის მიმდინარე და დაგეგმილი აქციები</option><option value="hidden">დამალულია</option></select></label><button className={button}>ძებნა</button>
    </form>
    <div className="rounded-card border border-line bg-surface">
      <p className="border-b border-line px-4 py-2 text-sm text-ink-2">ნაპოვნია {rows.length} პროდუქტი</p>
      <ul className="divide-y divide-line">{rows.slice((page-1)*30, page*30).map(p => <li key={p.id}>
        <Link prefetch={false} href={"/admin/catalog/" + p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-bg">
          <span><span className="block font-medium">{p.name}</span><span className="text-sm text-ink-2">{p.id} · {p.model}</span></span>
          <span className="text-sm">ონლაინ მარაგი · {stockText(p.availability)}</span>
          <span className="text-sm">{priceText(salePrice(p.price, row.saleWindows[p.id], checkedAt).promo ?? p.price.base)} · {edits.get(p.id)?.draft ? "მონახაზი" : p.visible ? "გამოქვეყნებულია" : "დამალულია"}</span>
        </Link></li>)}</ul>
    </div>
    {pages > 1 && <nav aria-label="კატალოგის გვერდები" className="flex items-center gap-4 text-sm">
      {page > 1 && <Link href={pageLink(page-1)} className={button}>წინა</Link>} {page} / {pages}
      {page < pages && <Link href={pageLink(page+1)} className={button}>შემდეგი</Link>}</nav>}
  </div>;
}
export default function Page(props: PageProps<"/admin/catalog">) {
  return <Suspense fallback={<AdminLoading/>}><CatalogList {...props} /></Suspense>;
}
