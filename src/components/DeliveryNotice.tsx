import Link from "next/link";
import { connection } from "next/server";
import { currentTariff } from "@/lib/delivery/remote";
import { formatTetri } from "@/lib/money";

export async function DeliveryNotice({details = false, compactClass}:{details?:boolean; compactClass?:string}) {
  await connection();
  const tariff = await currentTariff();
  if (compactClass) {
    const message = !tariff ? "მიწოდების პირობები"
      : tariff.thresholdMinor === 0 || tariff.feeMinor === 0 ? "უფასო მიწოდება მთელ საქართველოში"
      : `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან მთელ საქართველოში`;
    return <Link href="/info/delivery" data-has-tariff={!!tariff} className={compactClass}>{message}</Link>;
  }
  if (!tariff) return details ? <p>მიწოდების ტარიფი დროებით მიუწვდომელია.</p> : null;
  const headline = `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან — საქართველოს ყველა დასახლებულ პუნქტში.`;
  return details ? <p>{headline} ზღვარს ქვემოთ მიწოდება ღირს {formatTetri(tariff.feeMinor)} თითო შეკვეთაზე. თანხა ითვლება ფასდაკლებების შემდეგ, მძიმე ტექნიკის ჩათვლით. თვითგატანა — 0 ₾.</p>
    : <Link href="/info/delivery" className="block px-4 py-1 text-center text-sm underline underline-offset-4">{headline}</Link>;
}
