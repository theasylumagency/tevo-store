"use client";

import { useEffect, useState } from "react";
import { formatTetri } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import type { AlertView } from "@/lib/messaging/alert-model";
import ui from "./storefront/foundation.module.css";

async function post(values: Record<string,unknown>) {
  const response = await fetch("/api/storefront/product-alerts",{
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(values),
  });
  if (!response.ok) throw new Error("Request unavailable");
  return response.json();
}

export function ProductAlerts({productId,stock,price}:{productId:string;stock:boolean;price:number|null}) {
  const [status,setStatus] = useState<"ready"|"busy"|"done"|"error"|"invalid">("ready");
  return <details className="mt-4 text-sm leading-6">
    <summary className="py-2 font-semibold underline underline-offset-4">
      {stock ? "შემატყობინე, როცა შემოვა" : "შემატყობინე, როცა გაიაფდება"}
    </summary>
    {status === "done" ? <p role="status">თუ მოთხოვნა მიღებულია, SMS-ით მიიღებთ ბმულს. დასადასტურებლად გახსენით ის 15 წუთში. გაუქმებისთვის იგივე ბმული შეინახეთ.</p> :
      <form className="grid min-w-0 gap-3 py-2" onSubmit={async e=>{
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const phone = normalizePhone(String(form.get("phone") ?? ""));
        if (!phone || !/^\+9955\d{8}$/.test(phone)) { setStatus("invalid"); return; }
        setStatus("busy");
        try {
          await post({ action:"request",productId,kind:form.get("kind"),threshold:price ?? 0,
            phone,consent:form.get("consent")==="on" });
          setStatus("done");
        } catch { setStatus("error"); }
      }}>
        {stock && <label><input type="radio" name="kind" value="stock" defaultChecked /> როცა მარაგში დაბრუნდება</label>}
        {price !== null && <label><input type="radio" name="kind" value="price" defaultChecked={!stock} /> როცა ფასი {formatTetri(price)}-ზე ნაკლები იქნება და პროდუქტი მარაგშია</label>}
        <label>მობილურის ნომერი<input name="phone" type="tel" autoComplete="tel" placeholder="5XX XX XX XX" required maxLength={28}
          className="block w-full rounded-lg border border-line p-3 text-base" /></label>
        <label><input name="consent" type="checkbox" required /> მსურს SMS-ით მივიღო დადასტურების ბმული და შემდეგ ერთი შეტყობინება ამ პროდუქტზე. მოთხოვნა 90 დღე მოქმედებს. გაუქმება იმავე ბმულით შემიძლია.</label>
        {status==="invalid" && <p role="alert">შეამოწმეთ მობილურის ნომერი.</p>}
        {status==="error" && <p role="alert">მოთხოვნა ვერ გაიგზავნა. მოგვიანებით სცადეთ.</p>}
        <button className={ui.secondaryAction} disabled={status==="busy"}>{status==="busy" ? "იგზავნება…" : "დადასტურების ბმულის მიღება"}</button>
      </form>}
  </details>;
}

export function AlertManagement() {
  const [view,setView] = useState<AlertView>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  useEffect(()=>{
    let cancelled=false;
    const load=()=>{
      const token=window.location.hash.slice(1);
      post({action:"view",token}).then(data=>{if(!cancelled)setView(data);})
        .catch(()=>{if(!cancelled)setError(true);});
    };
    load();
    return ()=>{cancelled=true;};
  },[]);
  async function change(action:"confirm"|"cancel") {
    setBusy(true);
    setError(false);
    try { setView(await post({action,token:window.location.hash.slice(1)})); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-4" aria-live="polite">
    {error && <p role="alert">ბმული ვერ შემოწმდა. ხელახლა გახსენით მიღებული SMS-ის ბმული.</p>}
    {!view && !error && <p>მოთხოვნა მოწმდება…</p>}
    {view?.state==="expired" && <p>ბმული არასწორია ან ვადა გაუვიდა.</p>}
    {view?.state==="unavailable" && <p>პირობები შეიცვალა. მოთხოვნის დასადასტურებლად ხელახლა გახსენით პროდუქტის გვერდი.</p>}
    {view?.state==="finished" && <p>მოთხოვნა დასრულებულია.</p>}
    {view?.state==="cancelled" && <p>მოთხოვნა გაუქმებულია.</p>}
    {view?.product && <h2 className={ui.sectionTitle}>{view.product}</h2>}
    {(view?.state==="active" || view?.state==="pending") && <>
      <p>{view.kind==="price" ? "როცა ფასი "+view.price+"-ზე ნაკლები იქნება და პროდუქტი მარაგშია." : "როცა პროდუქტი მარაგში დაბრუნდება."}</p>
      {view.state==="pending" ? <>
        <p>დადასტურების შემდეგ მიიღებთ ერთ SMS-ს არჩეულ პროდუქტზე. მოთხოვნა 90 დღე მოქმედებს. მის გასაუქმებლად იგივე ბმული შეინახეთ.</p>
        <button type="button" className={ui.primaryAction} disabled={busy} onClick={()=>change("confirm")}>ვადასტურებ ერთჯერად SMS-ს</button>
      </> : <p>მოთხოვნა დადასტურებულია. მის გასაუქმებლად იგივე ბმული შეინახეთ.</p>}
      <button type="button" className={ui.secondaryAction} disabled={busy} onClick={()=>change("cancel")}>მოთხოვნის გაუქმება</button>
    </>}
  </section>;
}
