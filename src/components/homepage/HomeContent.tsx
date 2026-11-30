import { getStorefrontPresentation } from "@/config/presentation";
import { StandardHome } from "@/presentations/standard/Home";
import { AsylumHome } from "@/presentations/asylum-lab/Home";
import { prepareHome, type HomeContentInput } from "./prepare";

/** The public route and admin preview enter through this same server component. */
export async function HomeContent(input: HomeContentInput) {
  const presentation = getStorefrontPresentation();
  const model = await prepareHome(input);
  return presentation === "asylum-lab" ? <AsylumHome model={model} /> : <StandardHome model={model} />;
}
