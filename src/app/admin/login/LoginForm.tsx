"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions/admin";
import { t } from "@/i18n";

export function LoginForm({ next, named }: { next: string; named: boolean }) {
  const [state, action, pending] = useActionState<{ error?: boolean; locked?: boolean }, FormData>(loginAction, {});
  return (
    <form action={action} className="admin-gate-card space-y-4">
      <h1>შესვლა პანელში</h1>
      <input type="hidden" name="next" value={next} />
      {named && <label className="block"><span className="mb-1 block text-sm">ელფოსტა</span><input name="email" type="email" required autoComplete="username"
        className="w-full rounded-card border border-line bg-surface px-3 py-2" /></label>}
      <label className="block"><span className="mb-1 block text-sm">{t("admin.password")}</span>
        <input name="password" type="password" autoComplete="current-password" autoFocus={!named}
               className="w-full rounded-card border border-line bg-surface px-3 py-2" /></label>
      {state.error && <p className="text-sm text-warn" role="alert">{t("admin.login.error")}</p>}
      {state.locked && <p className="text-sm text-warn" role="alert">{t("admin.login.locked")}</p>}
      <button disabled={pending} className="w-full rounded-card bg-accent px-4 py-2.5 font-semibold text-accent-ink disabled:opacity-60">{t("admin.login")}</button>
    </form>
  );
}
