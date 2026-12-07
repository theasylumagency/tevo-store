import Link from "next/link";
import type { HomeScreen } from "./prepare";
import { valikoDefaults, type ValikoEditorial, type ValikoFilm } from "@/lib/homepage/model";
import { ValikoVideos } from "./ValikoVideos";
import css from "./valiko.module.css";

export function ValikoSection({ content, previewScreen, className, covers, profileHref }: {
  content: ValikoEditorial;
  previewScreen?: HomeScreen;
  className?: string;
  profileHref?: string;
  covers?: Partial<Record<ValikoFilm,string>>;
}) {
  const mobile = previewScreen === "mobile";
  return <section id="valiko" aria-labelledby="valiko-title" className={`${css.section} ${className ?? ""}`}>
    <div className={css.feature}>
      <picture>
        {!previewScreen && <source media="(max-width: 47.99rem)" srcSet="/valiko/v1/office-mobile.webp" width="2048" height="2048"/>}
        {/* Both crops are already optimized and preserve the photographer's framing. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={css.office} src={mobile ? "/valiko/v1/office-mobile.webp" : "/valiko/v1/office-desktop.webp"}
          width={mobile ? 2048 : 1672} height={mobile ? 2048 : 941} loading="lazy" decoding="async" alt="ვალიკო სამუშაო კაბინეტში, მაგიდასთან"/>
      </picture>
      <div className={css.copy}>
        <p className={css.disclosure}>ვალიკო — RODO-ს AI ამბასადორი.</p>
        <h2 id="valiko-title">{content.title || valikoDefaults.title}</h2>
        {content.description && <p className={css.lead}>{content.description}</p>}
        {profileHref && <Link className={css.profileLink} href={profileHref}>ვალიკოს გვერდზე გადასვლა <span aria-hidden="true">→</span></Link>}
      </div>
    </div>
    <ValikoVideos content={content} covers={covers}/>
  </section>;
}
