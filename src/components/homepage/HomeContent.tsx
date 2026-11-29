import "server-only";
import { getStorefrontPresentation, type StorefrontPresentation } from "@/config/presentation";
import { getStore } from "@/config/store";
import { badgeView } from "@/lib/badges/public";
import { getIndex, getNavigation } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { getStoreProfile } from "@/lib/settings";
import { getTopSellers } from "@/lib/homepage/cache";
import { normalizeHome, type HomeDocument } from "@/lib/homepage/model";
import { buildHomePresentation, type HomePreviewScreen } from "@/lib/homepage/presentation-model";
import { StandardHome, type HomeRendererProps } from "./StandardHome";
import type { ComponentType } from "react";

// The Lab deliberately reuses the reference renderer until its own implementation is ready.
// Both the published homepage and the admin preview enter through this single boundary.
const homeRenderers = {
  standard: StandardHome,
  "asylum-lab": StandardHome,
} satisfies Record<StorefrontPresentation, ComponentType<HomeRendererProps>>;

export async function HomeContent({ doc: input, offerOpen, previewScreen, previewAt }: {
  doc: HomeDocument; offerOpen: boolean; previewScreen?: HomePreviewScreen; previewAt?: number;
}) {
  const presentation = getStorefrontPresentation();
  const doc = normalizeHome(input);
  const active = doc.layouts[doc.preset];
  const [index, nav, media, sales, store, badges] = await Promise.all([getIndex(), getNavigation(), getAvailableMedia(),
    active.includes("popular") ? getTopSellers() : [], getStoreProfile(), previewScreen ? badgeView(doc, previewAt) : badgeView()]);
  const model = buildHomePresentation(doc, offerOpen, { index, nav, media, sales, store, badges, review: getStore().showReview });
  const Renderer = homeRenderers[presentation];
  return <Renderer model={model} presentation={presentation} previewScreen={previewScreen}/>;
}
