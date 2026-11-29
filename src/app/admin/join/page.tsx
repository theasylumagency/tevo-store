"use client";
import { useActionState } from "react";
import { joinAction } from "@/app/actions/team";
export default function JoinPage() {
  const [state, action, busy] = useActionState(joinAction, {});
  return <main id="admin-content" className="team mx-auto max-w-lg"><section><h1 className="text-xl font-bold">თანამშრომლის ანგარიშის გააქტიურება</h1>
    <form action={form => { form.set("token", window.location.hash.slice(1)); action(form); }} className="team-form">
      <label>აირჩიე პირადი პაროლი (მინიმუმ 12 სიმბოლო)<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
      {state.error && <p role="alert">{state.error}</p>}
      <button disabled={busy}>გააქტიურება და შესვლა</button>
    </form></section></main>;
}
