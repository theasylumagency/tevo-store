import { getStorefrontPresentation, isIndustrialPresentation } from "@/config/presentation";
import { StandardHome } from "@/presentations/standard/Home";
import { AsylumHome } from "@/presentations/asylum-lab/Home";
import { RodoHome } from "@/presentations/rodo/Home";
import { prepareHome, type HomeContentInput } from "./prepare";
import { getIndex } from "@/lib/catalog";
import { getRequestSearch } from "@/lib/catalog/request-search";
import { buildIronCards } from "@/lib/homepage/iron";

/** The public route and admin preview enter through this same server component. */
export async function HomeContent(input: HomeContentInput) {
  const presentation = getStorefrontPresentation();
  const model = await prepareHome(input);
  if (isIndustrialPresentation(presentation)) {
    const Home = presentation === "rodo" ? RodoHome : AsylumHome;
    const [{ catalog }, searchIndex] = await Promise.all([getIndex(), getRequestSearch()]);
    return <Home model={model} searchIndex={searchIndex} ironCards={buildIronCards(model.doc.iron, catalog, presentation)} />;
  }
  return <StandardHome model={model} />;
}
