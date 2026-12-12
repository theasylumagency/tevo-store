/** Presentation is deliberately independent of STORE_ID and operational/demo mode. */
export const STOREFRONT_PRESENTATIONS = ["standard", "asylum-lab", "rodo", "agrotrade"] as const;
export type StorefrontPresentation = (typeof STOREFRONT_PRESENTATIONS)[number];

/** Absent configuration preserves the reference storefront. A typo must not select a different skin. */
export function resolveStorefrontPresentation(value: string | undefined): StorefrontPresentation {
  if (value === undefined || value === "standard") return "standard";
  if (value === "asylum-lab" || value === "rodo" || value === "agrotrade") return value;
  throw new Error(`Unknown STOREFRONT_PRESENTATION: ${value}`);
}

/** Server/build configuration only; pass the resolved variant to renderers. */
export function getStorefrontPresentation(): StorefrontPresentation {
  return resolveStorefrontPresentation(process.env.STOREFRONT_PRESENTATION);
}

export const RODO_CATALOG_HREF = "/#catalog";

/** These presentations share behavioral guardrails, not brand-owned markup. */
export function isIndustrialPresentation(presentation: StorefrontPresentation): boolean {
  return presentation === "asylum-lab" || presentation === "rodo";
}
