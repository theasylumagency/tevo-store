"use client";

import type { DeliveryMethod } from "@/config/store";
import { DELIVERY_LABELS } from "@/lib/requests/model";
import { deliveryCharge,type DeliveryTariff } from "@/lib/delivery/tariff";
import { DestinationPicker, useDestination } from "../cart/DestinationPicker";
import { useState } from "react";
import { formatTetri } from "@/lib/money";
import { parseOfferMoney } from "@/lib/requests/offer-model";

const field = "w-full rounded-card border border-line px-3 py-2";
type Line = { productId: string; name: string; qty: number; initialPrice: string };
export function OfferAmounts({ lines,tariff,methods,preferred }: { lines: Line[];tariff:DeliveryTariff|null;methods:DeliveryMethod[];preferred:DeliveryMethod }) {
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(lines.map(l => [l.productId, l.initialPrice])));
  const [method,setMethod]=useState(preferred);
  const zonal = method === "delivery" && Boolean(tariff?.zonal);
  const directory = useDestination(zonal ? tariff?.revision : undefined);
  const amounts = lines.map(line => {
    const price = parseOfferMoney(prices[line.productId] ?? "");
    return price === null ? null : price * line.qty;
  });
  const subtotal = amounts.every(v => v !== null) ? amounts.reduce<number>((sum, n) => sum + (n ?? 0), 0) : null;
  const missing = zonal && !directory.selected;
  const deliveryFee=subtotal===null || missing ? null : deliveryCharge(tariff,subtotal,method,directory.selected?.zone);
  const total = subtotal !== null && deliveryFee !== null && subtotal + deliveryFee <= 2147483647 ? subtotal + deliveryFee : null;
  return <div className="space-y-3">
    <div className="divide-y divide-line">{lines.map(line => <label key={line.productId} className="grid gap-2 py-2 sm:grid-cols-[1fr_10rem] sm:items-center">
      <span>{line.name} · {line.qty} ც. — ერთეულის ფასი ₾</span>
      <input className={field} name={"price:" + line.productId} inputMode="decimal" required value={prices[line.productId] ?? ""}
        onChange={e => setPrices(previous => ({ ...previous, [line.productId]: e.target.value }))} />
    </label>)}</div>
    <label>მიღების წესი<select className={field} name="deliveryMethod" value={method} onChange={e=>setMethod(e.target.value as DeliveryMethod)}>
      {methods.map(m=><option key={m} value={m}>{DELIVERY_LABELS[m]}</option>)}</select></label>
    {method==="pickup" && tariff && <label>გატანის ადგილი<select required name="pickupId">{tariff.pickupPoints?.map(p=><option key={p.id} value={p.id}>{p.name} · {p.address}</option>)}</select></label>}
    {tariff?.zonal && <input type="hidden" name="tariffRevision" value={tariff.revision}/>}
    {zonal && <DestinationPicker directory={directory}/>}
    <p>მიწოდება · {missing ? "აირჩიეთ დასახლება" : formatTetri(deliveryFee)??"ტარიფი დროებით მიუწვდომელია"}</p>
    <input type="hidden" name="deliveryFee" value={deliveryFee===null?"":(deliveryFee/100).toFixed(2)}/>
    <div className="space-y-1 rounded-card border border-line p-3" aria-live="polite">
      <p className="text-sm text-ink-2">პროდუქტები: {formatTetri(subtotal) ?? "დასაზუსტებელია"}</p>
      <p className="font-semibold">სრული ღირებულება: <span data-testid="offer-preview-total">{formatTetri(total) ?? "დასაზუსტებელია"}</span></p>
    </div>
  </div>;
}
