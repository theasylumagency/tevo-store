import Link from "next/link";
import { connection } from "next/server";
import { deliveryInfo } from "@/lib/delivery/local-pickup";
import { publishedPickupPoints } from "@/lib/delivery/pickup";
import { getStore } from "@/config/store";
import { productCopy } from "@/i18n/product";
import { formatTetri } from "@/lib/money";

export async function DeliveryNotice({details = false, compactClass}:{details?:boolean; compactClass?:string}) {
  await connection();
  const { tariff } = await deliveryInfo();
  if (compactClass) {
    const message = !tariff ? "მიწოდების პირობები"
      : tariff.thresholdMinor === 0 || tariff.feeMinor === 0 ? "უფასო მიწოდება მთელ საქართველოში"
      : `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან მთელ საქართველოში`;
    return <Link href="/info/delivery" data-has-tariff={!!tariff} className={compactClass}>{message}</Link>;
  }
  if (!tariff) return details ? <p>მიწოდების ტარიფი დროებით მიუწვდომელია.</p> : null;
  const headline = `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან — საქართველოს ყველა დასახლებულ პუნქტში.`;
  return details ? <p>{headline} ზღვარს ქვემოთ მიწოდება ღირს {formatTetri(tariff.feeMinor)} თითო შეკვეთაზე. თანხა ითვლება ფასდაკლებების შემდეგ, მძიმე ტექნიკის ჩათვლით.
    {getStore().deliveryMethods.includes("pickup") && publishedPickupPoints(tariff).length > 0 && " თვითგატანა — 0 ₾."}</p>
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
