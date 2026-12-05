import type { StoreConfig } from "@/config/store";
import { withdrawalTemplate } from "@/content/purchase-documents";
import { contactPresentation } from "@/lib/contact-presentation";

export function WithdrawalForm({ store }: { store: StoreConfig }) {
  const form = withdrawalTemplate(store);
  const email = contactPresentation(store.contact).email;
  return <section className="mt-4 space-y-4">
    <div className="whitespace-pre-wrap break-words rounded-card border border-line p-4 leading-7">{form}</div>
    <div className="flex flex-wrap gap-4">
      <a className="font-semibold underline" download="withdrawal-form.txt"
        href={`data:text/plain;charset=utf-8,${encodeURIComponent("\uFEFF" + form)}`}>ფორმის ჩამოტვირთვა (.txt)</a>
      {email && <a className="font-semibold underline" href={`${email.href}?subject=${encodeURIComponent("ხელშეკრულებაზე უარის თქმა")}&body=${encodeURIComponent(form)}`}>ელფოსტაში გახსნა</a>}
    </div>
  </section>;
}
