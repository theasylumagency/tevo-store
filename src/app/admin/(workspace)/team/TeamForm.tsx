"use client";
import { useActionState } from "react";
import { teamAction } from "@/app/actions/team";
export function TeamForm({ children }: { children: React.ReactNode }) {
  const [result, action, busy] = useActionState(teamAction, {});
  const url = result.token ? location.origin + "/admin/join#" + result.token : "";
  return <form action={action} className="team-form"><fieldset disabled={busy}>{children}</fieldset>
    {result.error && <p role="alert" className="text-warn">{result.error}</p>}
    {url ? <label role="status">გაუზიარე თანამშრომელს ეს ერთჯერადი ბმული. მოქმედებს 48 საათი.
      <input aria-label="მოწვევის ბმული" readOnly value={url} onFocus={e => e.target.select()}/>
    </label> : result.done && <p role="status">ცვლილება შენახულია.</p>}
  </form>;
}
