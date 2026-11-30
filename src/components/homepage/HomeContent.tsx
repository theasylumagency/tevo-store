import { getStorefrontPresentation } from "@/config/presentation";
import { StandardHome } from "@/presentations/standard/Home";
import { AsylumHome } from "@/presentations/asylum-lab/Home";
import { prepareHome, type HomeContentInput } from "./prepare";
import { getIndex } from "@/lib/catalog";
import { createSearchIndex } from "@/lib/catalog/search";

/** The public route and admin preview enter through this same server component. */
export async function HomeContent(input: HomeContentInput) {
  const presentation = getStorefrontPresentation();
  const model = await prepareHome(input);
  if (presentation === "asylum-lab") {
    const { catalog, visible } = await getIndex();
    return <AsylumHome model={model} searchIndex={createSearchIndex(catalog, visible)} />;
  }
  return <StandardHome model={model} />;
}
