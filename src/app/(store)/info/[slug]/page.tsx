import { DeliveryNotice } from "@/components/DeliveryNotice";
import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LEGAL, LEGAL_SLUGS, type LegalSlug } from "@/content/legal";
import { ContactDetails } from "@/components/ContactDetails";
import { WithdrawalForm } from "@/components/WithdrawalForm";
import { LegalText } from "@/components/LegalText";
import { AnalyticsPreferenceControl } from "@/components/analytics/AnalyticsPreference";
import { getStoreProfile } from "@/lib/settings";
import { t } from "@/i18n";


export function generateStaticParams() {
  return LEGAL_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/info/[slug]">): Promise<Metadata> {
  const page = LEGAL[(await params).slug as LegalSlug];
  return page ? { title: t(page.title) } : {};
}

async function InfoContent({ params }: PageProps<"/info/[slug]">) {
  const { slug } = await params;
  const page = LEGAL[slug as LegalSlug];
  if (!page) notFound();
  const store = await getStoreProfile();
  return (
    <div className="grid gap-8 md:grid-cols-[220px_1fr]">
      <nav aria-label="მყიდველის ინფორმაცია" className="space-y-1 text-sm">
        {LEGAL_SLUGS.map((s) => (
          <Link key={s} href={`/info/${s}`} aria-current={s === slug ? "page" : undefined}
                className={`block rounded px-2 py-1.5 ${s === slug ? "bg-accent-soft text-accent" : "text-ink-2 hover:text-ink"}`}>
            {t(LEGAL[s].title)}
          </Link>
        ))}
      </nav>
      <article className="max-w-3xl">
        <h1 className="mb-2 text-2xl font-bold">{t(page.title)}</h1>
        <p className="mb-4 text-xs text-ink-2">{t("legal.version", { v: store.termsVersion })}</p>
        {!store.legalReviewed && (
          <p className="mb-6 rounded-card border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">{t("legal.draft")}</p>
        )}
        {slug === "contact" && <ContactDetails contact={store.contact} />}
        {slug === "delivery" && <DeliveryNotice details/>}
        <LegalText blocks={slug === "contact" ? page.blocks.slice(1) : page.blocks} store={store} />
        {slug === "withdrawal-form" && <WithdrawalForm store={store} />}
        {slug === "returns" && <div className="mt-4 flex flex-wrap gap-4 underline">
          <Link href="/info/withdrawal-form">{t("legal.withdrawalForm")}</Link>
          <Link href="/info/warranty">{t("legal.warranty")}</Link>
        </div>}
        {(slug === "warranty" || slug === "delivery") && <Link href="/info/contact" className="mt-4 inline-block underline">{t("legal.contact")}</Link>}
        {(slug === "warranty" || slug === "terms") && <p className="mt-4">
          <a className="underline" href="https://gcca.gov.ge/index.php?m=401">განცხადების წარდგენა კონკურენციისა და მომხმარებლის დაცვის სააგენტოში</a>
        </p>}
        {slug === "privacy" && <>
          <p className="my-4"><a className="underline" href="https://pdp.sao.ge/ka/content/1047/General-Information">პერსონალური მონაცემების შესახებ საჩივრის წარდგენა</a></p>
          <AnalyticsPreferenceControl />
        </>}
      </article>
    </div>
  );
}

/** params inside <Suspense> (see app/p/[slug]/page.tsx); unknown slugs are 404'd by the proxy. */
export default function InfoPage(props: PageProps<"/info/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-line/40" />}>
      <InfoContent {...props} />
    </Suspense>
  );
}
