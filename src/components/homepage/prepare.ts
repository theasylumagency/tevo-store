import "server-only";
import { badgeView } from "@/lib/badges/public";
import { getIndex, getNavigation } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { getStorefrontPresentation } from "@/config/presentation";
import { getStore } from "@/config/store";
import { getStoreProfile } from "@/lib/settings";
import { getTopSellers } from "@/lib/homepage/cache";
import { normalizeHome, type HomeDocument } from "@/lib/homepage/model";
import { buildHomePresentation } from "@/lib/homepage/presentation-model";

export type HomeScreen = "desktop" | "mobile";
export interface HomeContentInput {
  doc: HomeDocument;
  offerOpen: boolean;
  previewScreen?: HomeScreen;
  previewAt?: number;
}

/** Both public and draft-preview renderers consume the same server-side editorial decisions. */
export async function prepareHome({ doc: input, offerOpen, previewScreen, previewAt }: HomeContentInput) {
  const doc = normalizeHome(input);
  const active = doc.layouts[doc.preset];
  const [index, nav, media, sales, store, badges] = await Promise.all([getIndex(), getNavigation(), getAvailableMedia(),
    (active.includes("popular") || doc.rodoGroups.some(group => group.source === "sales")) ? getTopSellers() : [], getStoreProfile(), previewScreen ? badgeView(doc, previewAt) : badgeView()]);
  // Delivery facts come from the same store profile checkout uses; payment methods are resolved per request in HowToBuy.
  const purchase = { delivery: store.deliveryMethods, pickupAddress: store.contact.pickupAddress?.trim() || null };
  return { ...buildHomePresentation(doc, offerOpen, { index, nav, media, sales, store, badges, review: getStore().showReview, presentation: getStorefrontPresentation() }), previewScreen, purchase };
}

export type HomePresentationModel = Awaited<ReturnType<typeof prepareHome>>;
