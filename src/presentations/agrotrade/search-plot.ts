import { describePlot, plotLink, plotPath } from "./plot-state";

/** The selector accepts only structured answers. No free text, contact details or model guesses. */
export function plotFromSearch(text: string) {
  const { step, error } = describePlot(text);
  if (error || step.task || step.noTiller || step.goal === "travel") return plotPath;
  if (!step.area && !step.width && !step.spacing && !step.budget && (!step.goal || step.goal === "unsure")) return plotPath;
  return plotLink(step);
}
