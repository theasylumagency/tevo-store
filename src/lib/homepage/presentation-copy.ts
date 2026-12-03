import { isIndustrialPresentation, type StorefrontPresentation } from "@/config/presentation";
import { presetNames, presetSummaries, type Preset } from "./model";

const labNames: Record<Preset, string> = {
  catalog: "კატალოგზე აქცენტი",
  offer: "შეთავაზებაზე აქცენტი",
  guide: "არჩევანში დახმარება",
};
const labSummaries: Record<Preset, string> = {
  catalog: "ძირითადი ძიების შემდეგ პირველია გამორჩეული კატეგორიები.",
  offer: "ძირითადი ძიების შემდეგ პირველია მოქმედი შეთავაზება.",
  guide: "ძირითადი ძიების შემდეგ პირველია სამუშაოსა და ტექნიკის შერჩევის გზები.",
};

/** The same stored editorial intent has a presentation-specific realization. */
export function homePriorityCopy(presentation: StorefrontPresentation) {
  return isIndustrialPresentation(presentation) ? { names: labNames, summaries: labSummaries } :
    { names: presetNames, summaries: presetSummaries };
}
