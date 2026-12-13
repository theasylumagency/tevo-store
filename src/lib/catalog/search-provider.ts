import "server-only";
import { getStorefrontPresentation } from "@/config/presentation";

/** Runtime settings for search and plot interpretation. Never borrow another store's credentials. */
export function searchIntentConfig() {
  const agrotrade = getStorefrontPresentation() === "agrotrade";
  const key = (agrotrade ? process.env.AGROTRADE_OPENAI_API_KEY : process.env.RODO_OPENAI_API_KEY)?.trim();
  const model = agrotrade
    ? process.env.AGROTRADE_AI_MODEL?.trim()
    : process.env.RODO_SEARCH_MODEL?.trim() || "gpt-5.4-nano";
  return key && model ? { key, model } : null;
}
