"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { connectKhidiAction, checkKhidiAction } from "@/app/actions/khidi";
import { t } from "@/i18n";
import type { PairingView } from "@/lib/khidi/types";

export function PairingPanel({ initial, ready }: { initial: PairingView; ready: boolean }) {
  const [current, setCurrent] = useState(initial);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const pending = current.state === "PENDING" || current.state === "SUBMITTING";

  const waiting = current.catalog === "retry" || current.catalog === "empty";
  const run = useCallback(async (form?: FormData) => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { setCurrent(form ? await connectKhidiAction(form) : await checkKhidiAction()); }
    catch { setCurrent(last => ({ ...last, issue: "network" })); }
    finally { working.current = false; setBusy(false); }
  }, []);

  useEffect(() => {
    if (!pending && !current.connected) return;
    const checkIfVisible = () => { if (document.visibilityState === "visible") void run(); };
    const timer = pending || waiting ? window.setInterval(checkIfVisible, 15_000) : window.setTimeout(checkIfVisible, 0);
    return () => window.clearTimeout(timer);
  }, [pending, waiting, current.connected, run]);

  const form = <form action={run} className="mt-3 flex flex-wrap items-end gap-3">
    <label className="min-w-0 flex-1 text-sm">{t("admin.khidi.code")}
      <input className="mt-1 w-full rounded-card border border-line px-3 py-2 font-mono uppercase" name="code"
        required maxLength={80} autoComplete="off" spellCheck={false} autoCapitalize="characters" disabled={busy || !ready} />
    </label>
    <button disabled={busy || !ready} className="rounded-card bg-accent px-4 py-2 text-sm text-accent-ink">{t("admin.khidi.send")}</button>
  </form>;
  return <section className="space-y-3 rounded-card border border-line bg-surface p-4" aria-busy={busy}>
    <div aria-live="polite">
      <p className="font-semibold">{t(current.connected ? "admin.khidi.connected" : "admin.khidi.unconnected")}</p>
      {current.state && current.state !== "APPROVED" && <p className="mt-1 text-sm">{t(`admin.khidi.state.${current.state}`)}</p>}
      {current.catalog && <p className={waiting ? "mt-2 text-sm text-warn" : "mt-2 text-sm"}>
        {t(`admin.khidi.catalog.${current.catalog}`, { n: current.products ?? 0 })}
      </p>}
      {current.issue && <p className="mt-2 text-sm text-warn" role="alert">{t(`admin.khidi.issue.${current.issue}`)}</p>}
    </div>
    {(current.connected || pending) && <button type="button" className="text-sm underline" disabled={busy}
      onClick={() => void run()}>{t("admin.khidi.check")}</button>}
    {(!pending || current.issue === "secret") && (current.connected ?
      <details><summary className="cursor-pointer text-sm">{t("admin.khidi.reconnect")}</summary>{form}</details> : form)}
  </section>;
}
