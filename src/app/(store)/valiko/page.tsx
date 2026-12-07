import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorefrontPresentation } from "@/config/presentation";
import { absUrl } from "@/lib/site";
import { ValikoJournal } from "@/presentations/rodo/valiko/Journal";
import { valikoCardImage, valikoPath, valikoShareTitle } from "@/presentations/rodo/valiko/share";

const url = absUrl(valikoPath);
const description = "ვალიკოს ფერმაში, ორ მინდორს შორის, ძველი მსხალი დგას. ოდესღაც მისი ნაკვეთი სწორედ ამ ხესთან მთავრდებოდა.";
const image = {
  url: absUrl(valikoCardImage),
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "ვალიკო მზის ჩასვლისას კახეთის ვენახში მოტობლოკით მიწას ამუშავებს.",
};

export const metadata: Metadata = {
  title: { absolute: valikoShareTitle },
  description,
  alternates: { canonical: url },
  openGraph: {
    type: "website", siteName: "RODO", locale: "ka_GE", url,
    title: valikoShareTitle, description, images: [image],
  },
  twitter: {
    card: "summary_large_image", title: valikoShareTitle, description,
    images: [{ url: image.url, alt: image.alt }],
  },
};

export default function ValikoPage() {
  if (getStorefrontPresentation() !== "rodo") notFound();
  return <ValikoJournal shareUrl={url}/>;
}
