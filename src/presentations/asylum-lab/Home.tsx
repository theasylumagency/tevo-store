import { initialHome } from "@/lib/homepage/model";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import { HomeImage, HomeIntroActions, HomeDecisions, HomeSections } from "@/components/homepage/HomeBlocks";
import foundation from "@/components/storefront/foundation.module.css";
import shared from "@/components/homepage/home.module.css";
import css from "./home.module.css";
import theme from "./theme.module.css";

/** Experiment 001: an editorial opening, not a different catalog or purchase policy. */
export function AsylumHome({ model }: { model: HomePresentationModel }) {
  const { doc, available, introPhoto, primaryOffer, primaryGuide, previewScreen } = model;
  const decisions = <div className={css.decisionBand}><HomeDecisions model={model}/></div>;
  return <div className={`${shared.home} ${theme.theme} ${css.lab}`} data-home-preset={doc.preset} data-home-presentation="asylum-lab" data-home-renderer="asylum-lab">
    <div className={shared.stack}>
      <div className={css.opening}>
        <div className={css.masthead} data-testid="lab-masthead">
          <div className={css.wordmark}><span className={css.symbol} aria-hidden="true">↗</span><span>ASYLUM<span className={css.separator}> / </span>COMMERCE LAB</span></div>
          <span className={css.edition}>EXPERIMENT 001</span>
        </div>
        {!primaryOffer && <header className={css.hero} data-testid="lab-hero" data-compact={primaryGuide} data-photo={!!introPhoto}>
          <div className={css.heroCopy}>
            <p className={css.kicker}>შენი საქმე. შენი არჩევანი.</p>
            <h1 className={foundation.pageTitle}>{doc.intro.title.trim() || initialHome().intro.title}</h1>
            {doc.intro.text && <p className={foundation.lead}>{doc.intro.text}</p>}
            <HomeIntroActions model={model}/>
          </div>
          {introPhoto ? <div className={css.photoFrame}>
            <HomeImage file={introPhoto} options={doc.intro} available={available} priority={!primaryGuide} compact={primaryGuide} previewScreen={previewScreen}/>
          </div> : <div className={css.diagram} aria-hidden="true"><span className={css.diagramGrid}/><span className={css.orbit}/><span className={css.diagramMark}>↗</span><span className={css.diagramIndex}>01 / A</span></div>}
        </header>}
      </div>
      {!primaryOffer && decisions}
      <HomeSections model={model} afterPrimaryOffer={decisions}/>
    </div>
  </div>;
}
