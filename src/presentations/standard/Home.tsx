import { initialHome } from "@/lib/homepage/model";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import { HomeImage, HomeIntroActions, HomeDecisions, HomeSections } from "@/components/homepage/HomeBlocks";
import foundation from "@/components/storefront/foundation.module.css";
import css from "@/components/homepage/home.module.css";

/** Reference composition: retain the existing DOM, order, actions and CSS. */
export function StandardHome({ model }: { model: HomePresentationModel }) {
  const { doc, available, introPhoto, primaryOffer, primaryGuide, previewScreen } = model;
  const decisions = <HomeDecisions model={model}/>;
  return <div className={css.home} data-home-preset={doc.preset} data-home-presentation="standard" data-home-renderer="standard"><div className={css.stack}>
    {!primaryOffer && <header className={css.hero} data-photo={!!introPhoto} data-compact={primaryGuide}>
      <div className={css.heroCopy}>
        <h1 className={foundation.pageTitle}>{doc.intro.title.trim() || initialHome().intro.title}</h1>
        {doc.intro.text && <p className={foundation.lead}>{doc.intro.text}</p>}
        <HomeIntroActions model={model}/>
      </div>
      {introPhoto && <HomeImage file={introPhoto} options={doc.intro} available={available} priority={!primaryGuide} compact={primaryGuide} previewScreen={previewScreen}/>}
    </header>}
    {!primaryOffer && decisions}
    <HomeSections model={model} afterPrimaryOffer={decisions}/>
  </div></div>;
}
