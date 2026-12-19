import Link from "next/link";
import { connection } from "next/server";
import { deliveryInfo } from "@/lib/delivery/local-pickup";
import { publishedPickupPoints } from "@/lib/delivery/pickup";
import { getStore } from "@/config/store";
import { productCopy } from "@/i18n/product";
import { formatTetri } from "@/lib/money";

export async function DeliveryNotice({details = false}:{details?:boolean}) {
  await connection();
  const { tariff } = await deliveryInfo();
  if (!tariff) return details ? <p>მიწოდების ტარიფი დროებით მიუწვდომელია.</p> : null;
  const pickup = getStore().deliveryMethods.includes("pickup") && publishedPickupPoints(tariff).length > 0;
  if (tariff.zonal) {
    const free = tariff.thresholdMinor === 0 ? "მიწოდება უფასოა." : `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან.`;
    const prices = Object.values(tariff.zonal.fees);
    const low = Math.min(...prices), high = Math.max(...prices);
    const headline = high === 0 ? "მიწოდება უფასოა." : free;
    const terms = low === high
      ? `ზღვარს ქვემოთ მიწოდების საფასურია ${formatTetri(low)} თითო შეკვეთაზე.`
      : `ზღვარს ქვემოთ მიწოდების საფასური დასახლებაზეა დამოკიდებული. ზუსტ თანხას კალათაში ნახავთ დასახლების არჩევისთანავე.`;
    return details ? <p>{headline} {tariff.thresholdMinor > 0 && high > 0 && terms} თანხა ითვლება ფასდაკლებების შემდეგ, მძიმე ტექნიკის ჩათვლით.{pickup && " თვითგატანა უფასოა."}</p>
      : <Link href="/info/delivery" className="block px-4 py-1 text-center text-sm underline underline-offset-4">{headline}</Link>;
  }
  const headline = `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან — საქართველოს ყველა დასახლებულ პუნქტში.`;
  return details ? <p>{headline} ზღვარს ქვემოთ მიწოდება ღირს {formatTetri(tariff.feeMinor)} თითო შეკვეთაზე. თანხა ითვლება ფასდაკლებების შემდეგ, მძიმე ტექნიკის ჩათვლით.
    {pickup && " თვითგატანა — 0 ₾."}</p>
    : <Link href="/info/delivery" className="block px-4 py-1 text-center text-sm underline underline-offset-4">{headline}</Link>;
}

export async function PickupNotice({ localAddress, addressClass }: { localAddress: string | null; addressClass: string }) {
  await connection();
  const { tariff, localPickup } = await deliveryInfo();
  const points = publishedPickupPoints(tariff);
  if (!localPickup && !points.length) return null;
  return <li>{productCopy.pickup}
    {localPickup && localAddress && <span className={addressClass}>{localAddress}</span>}
    {points.map(p=><span key={p.id} className={addressClass}>{[p.name,p.address,p.hours].filter(Boolean).join(" · ")}</span>)}
  </li>;
}
