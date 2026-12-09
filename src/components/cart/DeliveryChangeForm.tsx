"use client";
import { useActionState } from "react";
import { submitDeliveryChange } from "@/app/actions/delivery-change";
import { changeKindText } from "@/lib/delivery/shipment";
export function DeliveryChangeForm({id,number,token="",staff=false}:{id:string;number:string;token?:string;staff?:boolean}){
  const [message,action,busy]=useActionState(submitDeliveryChange.bind(null,staff?"staff":"customer",token),"");
  return <details><summary>შეკვეთის ცვლილების მოთხოვნა</summary><form action={action}>
    <input type="hidden" name="number" value={number}/><input type="hidden" name="id" value={id}/>
    <label>რა გსურთ შეცვალოთ? <select name="kind">{Object.entries(changeKindText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>დეტალები <textarea name="note" required minLength={3} maxLength={500}/></label>
    <button disabled={busy}>მოთხოვნის გაგზავნა</button><p role="status">{message}</p>
  </form></details>;
}
