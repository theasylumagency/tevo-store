import { saleAction } from "@/app/actions/sales";
import { saleHistory } from "@/lib/catalog/sales";
import type { SaleWindow } from "@/lib/catalog/sale-model";
import { primary, field, button } from "../styles";
import { dateText, priceText } from "../format";

export async function SalePanel({ id, version, sale, floor, usual, visible, now }: {
  id: string; version: string; sale?: SaleWindow; floor: number | null; usual: number | null; visible: boolean; now: number;
}) {
  const history = await saleHistory(id);
  const live = sale && sale.end > now ? sale : null;
  const canStart = visible && floor !== null && usual !== null && usual > floor;
  return <section id="sale" className="space-y-3 rounded-card border border-line bg-surface p-5">
    <h2 className="text-lg font-semibold">მაღაზიის აქცია</h2>
    <p>ხიდის მინიმუმი · {priceText(floor)}. მაღაზიის ფასი აქციის გარეშე · {priceText(usual)}.</p>
    {live ? <><p>{live.start > now ? "დაგეგმილია" : "მიმდინარეა"} · {priceText(live.amount / 100)} · {dateText(new Date(live.start))} — {dateText(new Date(live.end))} (თბილისი)</p>
      <form action={saleAction}><input type="hidden" name="productId" value={id}/><input type="hidden" name="version" value={version}/>
        <input type="hidden" name="saleId" value={live.id}/><button className={button} name="intent" value="stop">
          {live.start > now ? "დაგეგმილი აქციის გაუქმება" : "აქციის დასრულება"}</button>
      </form></> : canStart ? <form action={saleAction} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="productId" value={id}/><input type="hidden" name="version" value={version}/>
        <label>აქციის ფასი (₾)<input className={field} name="amount" inputMode="decimal" required/></label>
        <label>დასაწყისი · ცარიელი ნიშნავს ახლავე<input className={field} name="start" type="datetime-local"/></label>
        <label>დასასრული · თბილისის დრო<input className={field} name="end" type="datetime-local" required/></label>
        <button className={primary} name="intent" value="start">აქციის გამოქვეყნება</button>
      </form> : <p className="text-sm text-ink-2">{!visible ? "აქციისთვის პროდუქტი საიტზე უნდა ჩანდეს." :
        floor === null || usual === null ? "აქციისთვის საჭიროა ხიდისა და მაღაზიის ფასები." : "მაღაზიის ფასი უკვე ხიდის მინიმუმზეა. ფასდაკლებისთვის სხვაობა აღარ არის."}</p>}
    {history.length > 0 && <details><summary>აქციების ისტორია</summary><ul className="mt-2 space-y-2 text-sm">{history.map(h => <li key={h.id}>
      {priceText(h.amount / 100)} · {dateText(h.starts)} — {dateText(h.ends)} · {h.actor}
      {h.closedAt && <> · შეწყდა {dateText(h.closedAt)} · {h.closedBy}</>}
    </li>)}</ul></details>}
  </section>;
}
