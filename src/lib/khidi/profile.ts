import "server-only";
import { getStore } from "@/config/store";
import { readSettingsForAdmin } from "@/lib/settings";
import type { PairingManifest, PairingProfile } from "./types";

export async function pairingProfile(): Promise<PairingProfile> {
  const { settings } = await readSettingsForAdmin();
  let origin: URL | null = null;
  try {
    const url = new URL(process.env.PUBLIC_BASE_URL ?? "");
    if (url.protocol === "https:" && !url.username && !url.password &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(url.hostname)) origin = url;
  } catch { /* An incomplete deployment URL is shown alongside the missing seller fields. */ }
  return { name: getStore().name, domain: origin?.hostname ?? null,
    mediaBaseUrl: origin ? new URL("/media/originals", origin).href : null,
    seller: settings.legal.name, taxId: settings.legal.idCode };
}

export function manifestFrom(profile: PairingProfile): PairingManifest | null {
  const { name, domain, mediaBaseUrl, seller, taxId } = profile;
  if (!domain || !mediaBaseUrl || !seller || seller.trim().length < 2 || !taxId || !/^(?:\d{9}|\d{11})$/.test(taxId)) return null;
  return { version: 1, name, domain, mediaBaseUrl, seller: { name: seller.trim(), taxId } };
}
