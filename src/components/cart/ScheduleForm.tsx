"use client";
import { useActionState } from "react";
import { changeOrderSchedule } from "@/app/actions/order-schedule";
import { scheduleLabels, type ScheduleKind } from "@/lib/messaging/schedule-rules";

type Props = { number:string; kind:ScheduleKind; item:number; revision:number; opted:boolean; dateLabel?:string;
  token?:string; staff:boolean; day?:string; min:string };

export function ScheduleForm({number,kind,item,revision,opted,dateLabel,token,staff,day,min}:Props) {
  const [message,submit,busy] = useActionState(changeOrderSchedule.bind(null,token??""),"");
  const action = staff ? "confirm" : opted ? "withdraw" : "subscribe";
  return <form action={submit} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
    <input type="hidden" name="number" value={number}/>
    <input type="hidden" name="kind" value={kind}/>
    <input type="hidden" name="item" value={item}/>
    <input type="hidden" name="revision" value={revision}/>
    <input type="hidden" name="action" value={action}/>
    {staff ? <label className="flex flex-wrap items-center gap-2">{scheduleLabels[kind]}
      <input key={revision} type="date" name="day" defaultValue={day} min={min} required
        className="rounded-card border border-line bg-surface px-2 py-1.5"/>
    </label> : <span>{scheduleLabels[kind]} · {dateLabel??"თარიღი დასაზუსტებელია"}</span>}
    <button disabled={busy} className={staff?"btn-quiet":"rounded-card border border-line px-3 py-2 font-semibold hover:underline"}>
      {busy ? "ინახება…" : staff ? (day?"თარიღის შეცვლა":"თარიღის დადასტურება") : opted?"შეხსენების გაუქმება":"შემახსენე SMS-ით"}
    </button>
    {staff && opted && <span>მყიდველმა SMS მოითხოვა</span>}
    <span role="status" className="text-ink-2">{message}</span>
  </form>;
}
