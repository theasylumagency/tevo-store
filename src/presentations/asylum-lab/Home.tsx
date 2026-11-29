import type { HomePresentationModel } from "@/components/homepage/prepare";
import { StandardHome } from "@/presentations/standard/Home";

/** Temporary reference renderer: a separate entry point for upcoming experiments, not a new design. */
export function AsylumHome({ model }: { model: HomePresentationModel }) {
  return <StandardHome model={model} presentation="asylum-lab" />;
}
