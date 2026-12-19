import type { StoreConfig } from "@/config/store";
import { t } from "@/i18n";
import { LEGAL, type LegalSlug } from "./legal";

export const PURCHASE_PAGES = ["delivery", "returns", "withdrawal-form", "warranty", "terms", "privacy", "contact"] as const satisfies readonly LegalSlug[];

export function legalValue(store: StoreConfig, key: string): string | null {
  if (key === "site") return process.env.PUBLIC_BASE_URL?.replace(/^https?:\/\//, "").replace(/\/$/, "") || store.name;
  const [group, field] = key.split(".");
  const fields = group === "legal" ? store.legal : group === "contact" ? store.contact : null;
  if (!fields || !Object.hasOwn(fields, field)) return null;
  const value: unknown = Reflect.get(fields, field);
  return typeof value === "string" ? value : null;
}

export function withdrawalTemplate(store: StoreConfig) {
  return [
    t("legal.withdrawalForm"),
    [store.legal.name, store.contact.pickupAddress || store.legal.legalAddress, store.contact.email].filter(Boolean).join("\n"),
    "გაცნობებთ, რომ უარს ვამბობ ნასყიდობის ხელშეკრულებაზე.",
    "შეკვეთის თარიღი ____________________\nნივთის მიღების თარიღი ____________________",
    "მომხმარებლის სახელი და გვარი ____________________\nმომხმარებლის მისამართი ____________________",
    "განცხადების თარიღი ____________________\nხელმოწერა (ქაღალდზე შევსებისას) ____________________",
  ].filter(Boolean).join("\n\n");
}

export function purchaseConditions(store: StoreConfig, { localPickup }: { localPickup: boolean }): string {
  const fill = (value: string) => value.replace(/\{\{([a-zA-Z.]+)\}\}/g, (_, key: string) =>
    legalValue(store, key) || "მონაცემი ჯერ გამოქვეყნებული არ არის");
  const sections = (["terms", "contact", "delivery", "returns", "warranty"] as const).map(slug => {
    const page = LEGAL[slug];
    // The order summary carries the chosen Khidi point. Only standalone pickup
    // uses the generic warehouse line. Leave legal and service addresses intact.
    const lines = page.blocks.flatMap(b => [b.h, b.p, ...(b.ul ?? [])])
      .filter((s): s is string => !!s)
      .filter(s => localPickup || slug !== "contact" || !s.includes("{{contact.pickupAddress}}"));
    return [t(page.title), ...lines.map(fill)].join("\n");
  });
  return [t("legal.version", { v: store.termsVersion }), ...sections, withdrawalTemplate(store)].join("\n\n");
}
