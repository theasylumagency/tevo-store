import type { ReactNode } from "react";
import css from "./product.module.css";

/** One set of facts and live purchase controls; a Lab-specific layout. */
export function LabProductOverview({ heading, media, purchase, summary }: {
  heading: ReactNode; media: ReactNode; purchase: ReactNode; summary: ReactNode;
}) {
  return <div className={css.overview} data-testid="lab-product-overview">
    {heading}{media}{purchase}{summary}
  </div>;
}
