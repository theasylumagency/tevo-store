import type { StoreContact } from "@/config/store";
import { contactPresentation } from "@/lib/contact-presentation";

export function ContactDetails({ contact }: { contact: StoreContact }) {
  const c=contactPresentation(contact);
  const rows=[
    {label:"ტელეფონი",value:c.phone?.label,href:c.phone?.href},
    {label:"ელფოსტა",value:c.email?.label,href:c.email?.href},
    {label:"სამუშაო საათები",value:c.hours},
    {label:"საწყობი (თვითგატანა)",value:contact.pickupAddress?.trim()},
    {label:"სერვის-ცენტრი",value:contact.serviceAddress?.trim()},
  ].filter(row=>Boolean(row.value));
  return <section className="space-y-3" aria-label="საკონტაქტო ინფორმაცია" data-testid="public-contact">
    {!c.phone&&!c.email&&<p className="rounded-card border border-line p-3 text-sm text-ink-2">ტელეფონი და ელფოსტა ამ ეტაპზე გამოქვეყნებული არ არის.</p>}
    {rows.length>0&&<dl className="divide-y divide-line">{rows.map(row=><div key={row.label} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm text-ink-2">{row.label}</dt>
      <dd className="min-w-0 break-words">{ "href" in row && row.href ? <a className="font-semibold text-accent underline" href={row.href}>{row.value}</a>:row.value}</dd>
    </div>)}</dl>}
  </section>;
}
