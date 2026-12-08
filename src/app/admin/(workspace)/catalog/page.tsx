import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { requireCatalogRole } from "@/lib/auth/admin";
import { adminCatalog } from "@/lib/catalog/editorial";
import { salePrice } from "@/lib/catalog/sale-model";
import { isShowcaseCatalog } from "@/lib/catalog/types";
import { readPairedShowcase, readPairedCanonicalCatalog } from "@/lib/khidi/showcase";
import { compareCanonicalCatalog } from "@/lib/khidi/catalog-readiness";
import { getAvailableMedia } from "@/lib/media";
import { CatalogInputError } from "@/lib/catalog/publication";
import { activateShowcaseAction, importAction } from "@/app/actions/catalog";
import { button } from "./styles";
import { priceText, stockText } from "./format";
import { AdminLoading } from "@/components/admin/AdminLoading";
import { AdminIcon } from "@/components/admin/AdminIcon";
import { mainImage } from "@/lib/catalog/product-media";

export const metadata = { title: "კატალოგის მართვა", robots: { index: false, follow: false } };

async function CatalogList({ searchParams }: PageProps<"/admin/catalog">) {
  await connection();
  const role = await requireCatalogRole();
  const [{ row, edits, checkedAt }, sp, media] = await Promise.all([adminCatalog(), searchParams, getAvailableMedia()]);
  const photos = new Set(media);
  const showcase = isShowcaseCatalog(row.published);
  let candidate: Awaited<ReturnType<typeof readPairedShowcase>> | undefined;
  let previewError: string | undefined;
  if (role === "admin" && sp.showcase === "preview") {
    try { candidate = await readPairedShowcase(); }
    catch (error) { previewError = error instanceof CatalogInputError ? error.message : "ხიდის კატალოგის წაკითხვა ვერ მოხერხდა."; }
  }
  let canonical: ReturnType<typeof compareCanonicalCatalog> | undefined;
  let canonicalAt: string | undefined;
  let canonicalError: string | undefined;
  if (role === "admin" && sp.canonical === "preview") {
    try {
      const result = await readPairedCanonicalCatalog();
      canonical = compareCanonicalCatalog(row.source, result.input.source, photos);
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
  const matches = (p: (typeof row.published.products)[number], filter: string) => {
    if (filter === "in-stock" && !(p.availability.available_to_sell && p.availability.available_to_sell > 0)) return false;
    const sale = row.saleWindows[p.id];
    if (filter === "sales" && (!sale || sale.end <= checkedAt)) return false;
    const draft = edits.get(p.id)?.draft;
    return !((filter === "draft" && !draft) || (filter === "visible" && !p.visible) || (filter === "hidden" && p.visible));
  };
  const found = row.published.products.filter(p => !q || [p.name, p.id, p.model, ...Object.values(p.codes), edits.get(p.id)?.draft?.name]
    .some(v => v?.toLowerCase().includes(q)));
  const rows = found.filter(p => matches(p, status));
  const filters = [["", "ყველა"], ["draft", "მონახაზით"], ["visible", "საიტზე ჩანს"], ["hidden", "დამალულია"],
    ["in-stock", "დადასტურებული ნაშთით"], ["sales", "აქციები"]] as const;
  const filterLink = (value: string) => "/admin/catalog" + (q || value ? "?" + new URLSearchParams({ ...(q && { q }), ...(value && { status: value }) }) : "");
  const pages = Math.max(1, Math.ceil(rows.length / 30));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const pageLink = (n: number) => "/admin/catalog?" + new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(n) });
  return <div className="space-y-5">
    <header className="page-head"><div><h1>პროდუქტების მართვა</h1><p>მოძებნე პროდუქტი და შეცვალე მისი ტექსტი ან ფასის წესი. ცვლილება ჯერ მონახაზად ინახება და საიტზე მხოლოდ გამოქვეყნების შემდეგ ჩანს.</p></div></header>
    {typeof sp.error === "string" && <p role="alert" className="text-warn">{sp.error}</p>}
    {sp.imported && <p role="status" className="text-accent">კატალოგი წყაროსთან სინქრონიზებულია.</p>}
    <form className="search-field" role="search">
      {status && <input type="hidden" name="status" value={status}/>}
      <AdminIcon name="search" size={18}/>
      <input name="q" type="search" defaultValue={q} aria-label="ძიება" placeholder="სახელი, SKU ან მოდელი"/>
      <button>ძებნა</button>
    </form>
    <nav className="pill-tabs" aria-label="მდგომარეობის მიხედვით">{filters.map(([value, label]) => {
      const n = found.filter(p => matches(p, value)).length;
      return <Link key={value} prefetch={false} href={filterLink(value)} aria-current={status === value ? "page" : undefined}
        data-empty={n === 0 ? "" : undefined}>{label} <span>{n}</span></Link>;
    })}</nav>
    {rows.length === 0 ? <div className="rounded-card border border-dashed border-line p-8 text-center text-ink-2">
      <p>{q ? "„" + q + "“ — ასეთი პროდუქტი ვერ მოიძებნა. სცადე მოდელის კოდი ან SKU." : "ამ ფილტრით პროდუქტი არ არის."}</p>
      {(q || status) && <Link href="/admin/catalog" className="mt-2 inline-block text-accent underline">ყველა პროდუქტის ნახვა</Link>}
    </div> : <div className="catalog-list">
      <p className="catalog-list-meta">{rows.length > 30 ? `${(page - 1) * 30 + 1}–${Math.min(page * 30, rows.length)} · სულ ` : "ნაპოვნია "}{rows.length} პროდუქტი</p>
      <ul>{rows.slice((page-1)*30, page*30).map(p => {
        const draft = edits.get(p.id)?.draft;
        const price = salePrice(p.price, row.saleWindows[p.id], checkedAt);
        const image = mainImage(p);
        const stock = p.availability;
        return <li key={p.id}>
          <span className="catalog-thumb">{image && photos.has(image.file)
            ? <Image fill sizes="48px" src={"/media/" + image.file} alt="" className="object-contain"/> : <AdminIcon name="catalog" size={18}/>}</span>
          <span className="catalog-name"><Link prefetch={false} href={"/admin/catalog/" + p.id} className="row-link">{draft?.name ?? p.name}</Link>
            <small>{p.id}{p.model && " · " + p.model}</small></span>
          <span className="catalog-stock" data-low={stock.available_to_sell === 0 || stock.status === "out_of_stock" ? "" : undefined}>{stockText(stock)}</span>
          <span className="catalog-price">{price.promo !== null && price.promo !== undefined ? <><b>{priceText(price.promo)}</b><s>{priceText(price.base)}</s></> : priceText(price.base)}</span>
          <span className="tone" data-tone={draft ? "wait" : p.visible ? "ok" : "quiet"}>{draft ? "მონახაზი" : p.visible ? "გამოქვეყნებულია" : "დამალულია"}</span>
        </li>;
      })}</ul>
    </div>}
    {pages > 1 && <nav aria-label="კატალოგის გვერდები" className="flex items-center gap-3 text-sm">
      {page > 1 && <Link href={pageLink(page-1)} className="btn-quiet">წინა</Link>}<span className="text-ink-2">გვერდი {page} / {pages}</span>
      {page < pages && <Link href={pageLink(page+1)} className="btn-quiet">შემდეგი</Link>}</nav>}
    {role === "admin" && <details open={sp.showcase === "preview" || sp.canonical === "preview" || !!sp.imported} className="rounded-card border border-line bg-surface p-4">
      <summary className="cursor-pointer font-medium">კატალოგის წყარო და იმპორტი</summary>
      <p className="mt-2 text-sm">{showcase ? "მოქმედი წყარო · ხიდის სატესტო კატალოგი" : row.source.source.kind === "legacy_woocommerce_export" ? "მოქმედი წყარო · ძველი კატალოგი" : "მოქმედი წყარო · კატალოგის იმპორტი"}</p>
      {pendingPhotos.length > 0 && <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-warn">Review-ში შერჩეული ფოტოები გადასატანია · {pendingPhotos.length}</summary>
        <p className="mt-2 text-ink-2">ამ პროდუქტებზე მოქმედი გალერეა დროებით შენარჩუნებულია.</p>
        <ul className="mt-2 space-y-1 pl-4">{pendingPhotos.map(p => <li key={p.id}><Link className="underline" href={"/admin/catalog/" + p.id}>{p.name}</Link> · {p.id}</li>)}</ul>
      </details>}
      <Link prefetch={false} className="mt-2 inline-block underline" href="/admin/catalog?showcase=preview">ხიდის სატესტო კატალოგის შედარება</Link>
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
      <form action={importAction} className="mt-3 space-y-2">
        <p className="text-sm text-ink-2">იმპორტის შემდეგ მაღაზიის საკუთარი ტექსტები, დანამატები და მონახაზები შენარჩუნდება.</p>
        <button className={button}>იმპორტის გაშვება</button>
      </form>
    </details>}
  </div>;
}
export default function Page(props: PageProps<"/admin/catalog">) {
  return <Suspense fallback={<AdminLoading/>}><CatalogList {...props} /></Suspense>;
}
