import type { StoreContact } from "@/config/store";
import { normalizePhone, formatPhone } from "./phone";

/** Public actionable channels, derived from actual configured data. */
export function contactPresentation(contact: Pick<StoreContact,"phone"|"email"|"hours">) {
  const phone=normalizePhone(contact.phone ?? "");
  const email=contact.email?.trim() ?? "";
  return {
    phone:phone ? { href:"tel:"+phone, label:formatPhone(phone) } : null,
    email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { href:"mailto:"+email, label:email } : null,
    hours:contact.hours?.trim() || null,
  };
}
export type ContactPresentation=ReturnType<typeof contactPresentation>;
