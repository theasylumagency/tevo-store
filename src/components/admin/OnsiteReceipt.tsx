"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { onsitePaymentAction } from "@/app/actions/admin";
import { formatTetri } from "@/lib/money";

function SubmitReceipt() {
  const { pending } = useFormStatus();
  return <button className="btn-primary" type="submit" disabled={pending}>
    {pending ? "ინახება…" : "თანხის მიღების დადასტურება"}
  </button>;
}

/** A staff receipt records an already collected amount. It never starts a bank transaction. */
export function OnsiteReceipt({ orderId, number, due }: { orderId: string; number: string; due: number }) {
  const [terminal, setTerminal] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  return <section className="next-step" aria-labelledby="onsite-title">
    <header>
      <h2 id="onsite-title">ადგილზე გადახდა · {formatTetri(due)}</h2>
      <p>შეკვეთა ჩაბარებულია. თანხის მიღება დაადასტურე მხოლოდ გადახდის შემოწმების შემდეგ.</p>
    </header>
    <form action={onsitePaymentAction} autoComplete="off">
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid w-full min-w-0 gap-3 text-sm md:grid-cols-3" onChange={() => setConfirmed(false)}>
        <label className="grid min-w-0 gap-1">მიღებული თანხა (₾)
          <input className="min-w-0 rounded-card border px-3 py-2" required name="amount" inputMode="decimal"
            pattern="[0-9]{1,8}([.,][0-9]{1,2})?" maxLength={11} title="შეიყვანე ლარი და თეთრი, მაგალითად 165,50" />
        </label>
        <label className="grid min-w-0 gap-1">გადახდის გზა
          <select className="min-w-0 rounded-card border px-3 py-2" name="instrument" required defaultValue=""
            onChange={e => setTerminal(e.target.value === "terminal")}>
            <option value="" disabled>აირჩიე</option>
            <option value="cash">ნაღდი ფული</option>
            <option value="terminal">ბარათი ტერმინალით</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1">{terminal ? "ტერმინალის ქვითრის ნომერი" : "ქვითრის ნომერი (არასავალდებულო)"}
          <input className="min-w-0 rounded-card border px-3 py-2" name="reference" required={terminal}
            maxLength={60} pattern="[\p{L}0-9._\/\-]{1,60}" title="გამოიყენე მხოლოდ ასოები, ციფრები და ნიშნები . _ / -" />
        </label>
      </div>
      <label className="flex w-full items-start gap-2 py-2 text-sm">
        <input type="checkbox" className="mt-1" name="confirmed" value="yes" required
          checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        <span>გადავამოწმე, რომ შეკვეთაზე №{number} მივიღეთ {formatTetri(due)}.</span>
      </label>
      <SubmitReceipt />
    </form>
  </section>;
}
