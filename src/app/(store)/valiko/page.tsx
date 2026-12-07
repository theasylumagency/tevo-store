import { notFound } from "next/navigation";
import { getStorefrontPresentation } from "@/config/presentation";
import { ValikoJournal } from "@/presentations/rodo/valiko/Journal";

export const metadata = {
  title: "გაიცანით ვალიკო",
  description: "ვალიკო AI — ფერმერის სამუშაო რვეული, შეხვედრები და საქართველო მისი თვალით.",
  openGraph: { title: "გაიცანით ვალიკო", images: ["/valiko/journal-v1/desktop-poster.webp"] },
};

export default function ValikoPage() {
  if (getStorefrontPresentation() !== "rodo") notFound();
  return <ValikoJournal/>;
}
