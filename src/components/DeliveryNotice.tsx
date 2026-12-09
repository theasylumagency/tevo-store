import Link from "next/link";
import { connection } from "next/server";
import { currentTariff } from "@/lib/delivery/remote";
import { formatTetri } from "@/lib/money";

export async function DeliveryNotice({details = false}:{details?:boolean}) {
  await connection();
  const tariff = await currentTariff();
  if (!tariff) return details ? <p>მიწოდების ტარიფი დროებით მიუწვდომელია.</p> : null;
  const headline = `უფასო მიწოდება ${formatTetri(tariff.thresholdMinor)}-დან — საქართველოს ყველა დასახლებულ პუნქტში.`;
  return details ? <p>{headline} ზღვარს ქვემოთ მიწოდება ღირს {formatTetri(tariff.feeMinor)} თითო შეკვეთაზე. თანხა ითვლება ფასდაკლებების შემდეგ, მძიმე ტექნიკის ჩათვლით. თვითგატანა — 0 ₾.</p>
    : <Link href="/info/delivery" className="block px-4 py-1 text-center text-sm underline underline-offset-4">{headline}</Link>;
}
