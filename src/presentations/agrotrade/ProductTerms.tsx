import Link from "next/link";
import { formatTetri, toTetri } from "@/lib/money";
import { currentTariff } from "@/lib/delivery/remote";
import { publishedPickupPoints } from "@/lib/delivery/pickup";
import { deliveryCharge, type DeliveryTariff } from "@/lib/delivery/tariff";
import { checkoutRouting, bankName } from "@/lib/payments/routing";
import { paymentsMode } from "@/lib/payments/providers";
import type { Product } from "@/lib/catalog/types";
import type { productQuestions } from "./product-questions";
import { Arrow } from "./Brand";
import css from "./paths.module.css";

// The agreed launch tariff is for the disconnected demo only. Never used to quote or charge a cart.
const sampleTariff: DeliveryTariff = { revision: 0, thresholdMinor: 30000, feeMinor: 1500 };

export async function ProductTerms({ product, sample, orderable, machine }: {
  product: Product; sample: boolean; orderable: boolean; machine: boolean;
}) {
  const [tariff, routes] = await Promise.all([sample ? sampleTariff : currentTariff(),
    orderable && paymentsMode() === "live" ? checkoutRouting() : null]);
  const unit = product.price.promo ?? product.price.base;
  const fee = unit === null ? null : deliveryCharge(tariff, toTetri(unit));
  const freeEverywhere=tariff && (tariff.thresholdMinor===0 || (tariff.zonal
    ? Object.values(tariff.zonal.fees).every(n=>n===0) : tariff.feeMinor===0));
  const installments = routes?.methods.includes("installment") ? routes.installments.map(p => bankName(p.id))
    .flatMap(bank => bank === "bog" ? ["საქართველოს ბანკი"] : bank === "tbc" ? ["თიბისი"] : []) : [];
  const ask = (topic: keyof typeof productQuestions, label: string) =>
    <Link prefetch={false} href={"/request?" + new URLSearchParams({product:product.id, topic,
      ...(topic === "delivery" ? {delivery:"delivery"} : {})})}>{label}<Arrow diagonal/></Link>;
  return <section className={css.terms} aria-label="მიწოდება და მომსახურება" data-agro-terms="">
    <div>
      <strong>{fee === null ? "მიწოდება და მომსახურება" : "ერთი ცალის მიწოდება"}</strong>
      {fee !== null && <b>{fee === 0 ? "უფასო" : formatTetri(fee)}</b>}
    </div>
    {tariff && <p>{sample && "სატესტო ტარიფი · "}{!freeEverywhere
      ? <>უფასო მიწოდება <span>{formatTetri(tariff.thresholdMinor)}-დან</span></> : "უფასო მიწოდება"}</p>}
    {tariff?.zonal && fee===null && unit!==null && <p>ზუსტ თანხას კალათაში ნახავთ დასახლების არჩევისას.</p>}
    {publishedPickupPoints(tariff).length > 0 && <p>საწყობიდან გატანა უფასოა</p>}
    {!!installments.length && <p>განვადება · {installments.join(" ან ")}</p>}
    <nav aria-label="კითხვები ამ პროდუქტზე">
      {ask("delivery", fee === null || sample ? "იკითხე მიწოდების ფასი და ვადა" : "იკითხე მიწოდების ვადა")}
      {machine && ask("assembly", "რა შედის ფასში და ვინ აწყობს?")}
      {ask("warranty", "სად არის სერვისი და რა გარანტია აქვს?")}
      {ask("installment", "რა პირობებია განვადებისთვის?")}
    </nav>
    <div className={css.policies}>
      <Link href="/info/delivery">მიწოდება</Link>
      <Link href="/info/warranty">გარანტია და სერვისი</Link>
      <Link href="/info/returns">დაბრუნება</Link>
    </div>
  </section>;
}
