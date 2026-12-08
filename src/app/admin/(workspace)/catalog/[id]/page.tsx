import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCatalogRole } from "@/lib/auth/admin";
import { editorProduct } from "@/lib/catalog/editorial";
import type { Product } from "@/lib/catalog/types";
import { getAvailableMedia } from "@/lib/media";
import { mainImage } from "@/lib/catalog/product-media";
import { AdminIcon } from "@/components/admin/AdminIcon";
import { restoreAction } from "@/app/actions/catalog";
import { salePrice } from "@/lib/catalog/sale-model";
import { SalePanel } from "./SalePanel";
import { EditForm } from "../controls";
import { dateText, priceText, ruleText, stockText } from "../format";
import { button } from "../styles";
import { AdminLoading } from "@/components/admin/AdminLoading";

export const metadata = { title: "პროდუქტის რედაქტირება", robots: { index: false, follow: false } };
const copy = ({ name, subtitle, description, features }: Product) => ({ name, subtitle, description, features });

async function Editor({ params, searchParams }: PageProps<"/admin/catalog/[id]">) {
  const role = await requireCatalogRole();
  const { id } = await params;
  const data = await editorProduct(id);
  if (!data) notFound();
  const { edit, source, published, history, token, globalRule, applied } = data;
  const sp = await searchParams;
  const effective = salePrice(published.price, data.sale, data.checkedAt);
  const image = mainImage(published);
  const photos = new Set(await getAvailableMedia());
  const status = edit?.draft ? { tone: "wait", label: "შენახული მონახაზი" } : published.visible
    ? { tone: "ok", label: "გამოქვეყნებულია" } : { tone: "quiet", label: "საიტზე დამალულია" };
  return <div className="space-y-5">
    <header className="space-y-2">
      <Link href="/admin/catalog" className="text-sm text-ink-2 hover:text-ink">← კატალოგი</Link>
      <h1>{published.name}</h1>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
        <span className="tone" data-tone={status.tone}>{status.label}</span><span>{source.id}</span>{source.model && <span>მოდელი {source.model}</span>}
      </p>
    </header>
    {typeof sp.error === "string" && <p className="desk-alert" role="alert">{sp.error}</p>}
    {(sp.saved || sp.published) && <p className="editor-notice" role="status"><AdminIcon name="check" size={18}/>{sp.saved ? "მონახაზი შენახულია. საიტზე გამოსაჩენად გახსენი წინასწარი ნახვა და გამოაქვეყნე." : "ცვლილებები გამოქვეყნდა."}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
      <EditForm key={token} id={id} token={token} source={copy(source)} published={copy(published)} edits={edit?.draft ?? edit?.live ?? {}} />
      <aside className="editor-aside">
        <span className="editor-photo">{image && photos.has(image.file)
          ? <Image fill sizes="(min-width: 1024px) 320px, 100vw" src={"/media/" + image.file} alt={published.name} className="object-contain"/>
          : <span className="text-sm">ფოტო არ არის</span>}</span>
        {source.photo_selection_pending && <p role="status" className="text-sm text-warn">Review-ში შერჩეული ფოტოები სრულად ჯერ არ არის გადატანილი. მოქმედი გალერეა დროებით შენარჩუნებულია.</p>}
        <dl className="editor-facts">
          <div><dt>ონლაინ მარაგი</dt><dd>{stockText(published.availability)}</dd></div>
          <div><dt>საიტზე ფასი</dt><dd className="font-semibold">{priceText(effective.promo ?? effective.base)}</dd></div>
          <div><dt>წყაროს ფასი</dt><dd>{priceText(source.price.promo ?? source.price.base)}</dd></div>
          <div><dt>მოქმედი წესი</dt><dd>{{product:"პროდუქტის დანამატი",store:"მაღაზიის დანამატი",source:"წყაროს ფასი"}[applied.origin]} · {ruleText(applied.rule)}</dd></div>
          <div><dt>მაღაზიის საერთო წესი</dt><dd>{ruleText(globalRule)}</dd></div>
        </dl>
        <div className="grid gap-2">
          {edit?.draft && <Link className="btn-primary justify-center" href={"/admin/catalog/" + id + "/preview"}>{role === "admin" ? "მონახაზის ნახვა და გამოქვეყნება" : "შენახული მონახაზის ნახვა"}</Link>}
          {published.visible && <a className="btn-quiet justify-center" href={"/p/" + published.slug} target="_blank" rel="noopener">
            <AdminIcon name="external" size={16}/>საჯარო გვერდის ნახვა</a>}
          {role === "admin" && published.visible && <Link className="btn-quiet justify-center" href={"/admin/homepage?feature=" + id}>მთავარ გვერდზე გამორჩევა</Link>}
        </div>
      </aside>
    </div>
    {sp.sale && <p role="status">{sp.sale === "stop" ? "აქცია დასრულდა." : "აქცია შენახულია."}</p>}
    {role === "admin" && <SalePanel id={id} version={data.version} sale={data.sale} now={data.checkedAt} visible={published.visible}
      usual={published.price.promo ?? published.price.base} floor={source.price.promo ?? source.price.base}/>}
    {history.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold">ვერსიების ისტორია</h2><div>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">{history.map(h =>
        <li key={h.id} className="p-3"><details><summary className="cursor-pointer">
          {h.actor === "source" ? "საწყისი ვერსია" : "გამოქვეყნებული ვერსია"} · {h.actor !== "source" && h.actor !== "admin" && h.actor + " · "}{dateText(h.createdAt)} · {h.resolved?.name}</summary>
          <div className="mt-3 space-y-2 text-sm"><p>{h.resolved?.subtitle}</p><p className="whitespace-pre-line">{h.resolved?.description}</p>
            <p>{h.resolved?.features.join(" · ")}</p><p>იმ დროის ფასი · {priceText(h.resolved?.price.promo ?? h.resolved?.price.base ?? null)}</p>
            <p className="text-ink-2">აღდგება მაღაზიის ცვლილებები. მემკვიდრეობით მიღებული ველები მიმდინარე წყაროს მიჰყვება.</p>
            <form action={restoreAction}><input type="hidden" name="id" value={id}/><input type="hidden" name="token" value={token}/>
              <input type="hidden" name="version" value={h.id}/><button className={button}>მონახაზად აღდგენა</button></form></div>
        </details></li>)}</ul></div></section>}
  </div>;
}

export default function Page(props: PageProps<"/admin/catalog/[id]">) {
  return <Suspense fallback={<AdminLoading/>}><Editor {...props}/></Suspense>;
}
