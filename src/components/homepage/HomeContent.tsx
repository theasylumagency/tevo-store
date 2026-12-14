import { getStorefrontPresentation, isIndustrialPresentation } from "@/config/presentation";
import { AgrotradeHome } from "@/presentations/agrotrade/Home";
import { StandardHome } from "@/presentations/standard/Home";
import { AsylumHome } from "@/presentations/asylum-lab/Home";
import { RodoHome } from "@/presentations/rodo/Home";
import { prepareHome, type HomeContentInput } from "./prepare";
import { getIndex } from "@/lib/catalog";
import { createSearchIndex } from "@/lib/catalog/search";
import { buildIronCards } from "@/lib/homepage/iron";

/** The public route and admin preview enter through this same server component. */
export async function HomeContent(input: HomeContentInput) {
  const presentation = getStorefrontPresentation();
  const model = await prepareHome(input);
  if (presentation === "agrotrade") return <AgrotradeHome model={model}/>;
  if (isIndustrialPresentation(presentation)) {
    const Home = presentation === "rodo" ? RodoHome : AsylumHome;
    const { catalog, visible } = await getIndex();
    return <Home model={model} searchIndex={createSearchIndex(catalog, visible)} ironCards={buildIronCards(model.doc.iron, catalog, presentation)} />;
  }
  return <StandardHome model={model} />;
}
