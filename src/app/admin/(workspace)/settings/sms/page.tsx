import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/config/store";
import { isAdmin } from "@/lib/auth/admin";
import { AdminLoading } from "@/components/admin/AdminLoading";
import { readSmsPreferences } from "@/lib/messaging/preferences";
import { getSmsSender } from "@/lib/messaging/sms";
import { SmsForm } from "./SmsForm";

export const metadata = { title: "SMS შეტყობინებები", robots: { index: false, follow: false } };

async function SmsSettings() {
  await connection();
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/settings/sms");
  const store = getStore();
  const { revision, enabled, disabled, templates } = await readSmsPreferences(store.id);
  const provider = getSmsSender()?.id;
  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/settings" className="text-sm underline">← პარამეტრები</Link>
      <h1 className="text-2xl font-bold">SMS შეტყობინებები · {store.name}</h1>
      <p className="text-sm text-ink-2">
        {provider === "smsoffice" ? <>გამგზავნი <strong>{process.env.SMS_SENDER}</strong> · SMSOffice</>
          : provider === "console" ? "სატესტო რეჟიმში შეტყობინებები ტელეფონზე არ იგზავნება."
          : "SMSOffice სერვერზე გამორთულია ან დაყენება არ დასრულებულა. შეტყობინებები არ გაიგზავნება."}
      </p>
      <SmsForm storeId={store.id} initial={{ enabled, disabled, templates }} revision={revision} />
    </div>
  );
}

export default function SmsPage() {
  return <Suspense fallback={<AdminLoading />}><SmsSettings /></Suspense>;
}
