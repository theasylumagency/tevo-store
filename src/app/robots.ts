import type { MetadataRoute } from "next";
import { getStorefrontPresentation } from "@/config/presentation";
import { valikoCardImage, valikoPath } from "@/presentations/rodo/valiko/share";
import { getStore } from "@/config/store";
import { absUrl, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  if (getStore().showReview) {
    const closed = { userAgent: "*", disallow: "/" };
    if (getStorefrontPresentation() !== "rodo") return { rules: closed };
    return { rules: [closed, {
      userAgent: ["facebookexternalhit", "meta-externalfetcher", "WhatsApp", "TelegramBot", "Twitterbot"],
      allow: [valikoPath + "$", valikoPath + "?", valikoCardImage + "$"], disallow: "/",
    }] };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/cart", "/checkout", "/order/", "/request", "/pay/", "/o/", "/search"] },
    sitemap: absUrl("/sitemap.xml"),
    host: siteUrl(),
  };
}
