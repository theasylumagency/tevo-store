import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth/admin";
import { connectionView } from "@/lib/khidi/pairing";
import { manifestFrom, pairingProfile } from "@/lib/khidi/profile";
import { t } from "@/i18n";
import { PairingPanel } from "./PairingPanel";
import { AdminLoading } from "@/components/admin/AdminLoading";

async function ConnectionSettings() {
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/settings/khidi");
  const [profile, initial] = await Promise.all([pairingProfile(), connectionView()]);
  const fields = [
    [t("admin.khidi.store"), profile.name],
    [t("admin.khidi.domain"), profile.domain],
    [t("admin.settings.legal.name"), profile.seller],
    [t("admin.settings.legal.idCode"), profile.taxId],
    [t("admin.khidi.media"), profile.mediaBaseUrl],
  ];
  return <div className="max-w-3xl space-y-6">
    <Link className="text-sm text-ink-2 underline" href="/admin/settings">{t("admin.settings.title")}</Link>
    <h1 className="text-2xl font-bold">{t("admin.khidi.title")}</h1>
    <dl className="divide-y divide-line rounded-card border border-line bg-surface px-4">
      {fields.map(([label, value]) => <div key={label} className="grid gap-1 py-3 text-sm sm:grid-cols-2">
        <dt className="text-ink-2">{label}</dt><dd className="break-words font-medium">{value || t("admin.khidi.missing")}</dd>
      </div>)}
    </dl>
    {(!profile.seller || profile.seller.length < 2 || !profile.taxId) &&
      <Link className="block text-sm underline" href="/admin/settings#seller">{t("admin.khidi.edit")}</Link>}
    {!profile.domain && <p className="text-sm text-warn">{t("admin.khidi.address_setup")}</p>}
    <PairingPanel initial={initial} ready={!!manifestFrom(profile)} />
  </div>;
}

export default function KhidiSettingsPage() {
  return <Suspense fallback={<AdminLoading/>}><ConnectionSettings /></Suspense>;
}
