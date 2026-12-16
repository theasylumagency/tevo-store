"use client";
import { GEORGIA_REGIONS } from "@/config/store";
import { useActionState,useState } from "react";
import { submitDeliveryChange } from "@/app/actions/delivery-change";
import { changeKindText } from "@/lib/delivery/shipment";
export function DeliveryChangeForm({id,number,token="",staff=false,locality}:{id:string;number:string;token?:string;staff?:boolean;locality?:{region:string;city:string}}){
  const [message,action,busy]=useActionState(submitDeliveryChange.bind(null,staff?"staff":"customer",token),"");
  const [kind,setKind]=useState("items");
  return <details><summary>შეკვეთის ცვლილების მოთხოვნა</summary><form action={action}>
    <input type="hidden" name="number" value={number}/><input type="hidden" name="id" value={id}/>
    <label>რა გსურთ შეცვალოთ? <select name="kind" value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(changeKindText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    {kind==="address"&&<fieldset><legend>ახალი მიწოდების მისამართი</legend>
      {locality ? <>
        <p>აქ შეგიძლიათ დააზუსტოთ ქუჩა და სახლის ნომერი. სხვა დასახლებაში გადასატანად დაგვიკავშირდით პირობების შესათანხმებლად.</p>
        <label>რეგიონი <input name="region" readOnly value={locality.region}/></label>
        <label>ქალაქი ან სოფელი <input name="city" readOnly value={locality.city}/></label>
      </> : <><label>რეგიონი <select name="region" required defaultValue="">
      <option value="">აირჩიეთ</option>{GEORGIA_REGIONS.map(r=><option key={r} value={r}>{r}</option>)}</select></label>
      <label>ქალაქი ან სოფელი <input name="city" required minLength={2} maxLength={120}/></label></>}
      <label>მისამართი <input name="address" required minLength={3} maxLength={250}/></label></fieldset>}
    <label>დეტალები <textarea name="note" required minLength={3} maxLength={500}/></label>
    <button disabled={busy}>მოთხოვნის გაგზავნა</button><p role="status">{message}</p>
  </form></details>;
}
