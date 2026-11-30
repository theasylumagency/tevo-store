import { getStorefrontPresentation, type StorefrontPresentation } from "@/config/presentation";
import { StandardHome } from "@/presentations/standard/Home";
import { AsylumHome } from "@/presentations/asylum-lab/Home";
import { prepareHome, type HomeContentInput } from "./prepare";

/** The public route and admin preview enter through this same server component. */
export async function HomeContent({ previewPresentation, ...input }: HomeContentInput & { previewPresentation?: StorefrontPresentation }) {
  // Only the authenticated admin preview supplies an override; public routes retain build configuration.
  const presentation = previewPresentation ?? getStorefrontPresentation();
  const model = await prepareHome(input);
  return presentation === "asylum-lab" ? <AsylumHome model={model} /> : <StandardHome model={model} />;
}
