import { getDb } from "@/db";
import type { Order, OrderItem } from "@/db/schema";
import { ScheduleForm } from "./ScheduleForm";
import { schedulesForOrder } from "@/lib/messaging/schedules";
import { readSmsPreferences } from "@/lib/messaging/preferences";
import { isSmsEnabled } from "@/lib/messaging/policy";
import { getSmsSender } from "@/lib/messaging/sms";
import { dayLabel, addDays, localDay, deliveryEligible, reminderEligible, type ScheduleKind } from "@/lib/messaging/schedule-rules";

export async function OrderSchedules({order,items,token,staff=false,bankPending=false}:{
  order:Order; items:OrderItem[]; token?:string; staff?:boolean; bankPending?:boolean;
}) {
  if (!order.number || order.status==="pending_payment") return null;
  const db = await getDb();
  const [saved,prefs] = await Promise.all([schedulesForOrder(db,order),readSmsPreferences(order.storeId,db)]);
  const today = localDay(), tomorrow = addDays(today,1);
  const delivery = saved.find(s=>s.kind==="date");
  const dateVisible = !bankPending && deliveryEligible(order) && (staff || (delivery?.day && delivery.day>=today));
  const provider = !!getSmsSender();
  function form(kind: ScheduleKind,item: number) {
    const row = saved.find(s=>s.kind===kind && s.item===item);
    return <ScheduleForm key={kind} kind={kind} number={order.number!} item={item} revision={row?.revision??0} token={token} staff={staff}
      opted={!!row?.opted} day={row?.day??undefined} dateLabel={row?.day?dayLabel(row.day):undefined} min={kind==="date"?today:tomorrow}/>;
  }
  const groups = items.flatMap(item=>{
    const eligible = !bankPending && reminderEligible(order,item);
    const kinds = (["service","warranty"] as const).filter(kind=>{
      const row = saved.find(s=>s.kind===kind && s.item===item.id);
      if (row?.opted && !staff) return true; // Keep withdrawal accessible even when SMS has been switched off.
      return eligible && (staff ? !!row || isSmsEnabled(kind,prefs,order.createdAt)
        : provider && isSmsEnabled(kind,prefs,order.createdAt) && !row?.queued && (!row?.day || row.day>today));
    });
    return kinds.length ? [<div key={item.id} className="mt-4 border-t border-line pt-3">
      <h3 className="font-semibold">{item.name}</h3>{kinds.map(kind=>form(kind,item.id))}
    </div>] : [];
  });
  if (!dateVisible && !groups.length) return null;
  return <section className="space-y-4 rounded-card border border-line bg-surface p-4">
    {dateVisible && (staff ? <div>
      <p className="text-sm text-ink-2">მიუთითეთ მხოლოდ შეთანხმებული დღე. თარიღი გამოჩნდება შეკვეთის გვერდზე. შეტყობინებას ჩართული არხებით გავაგზავნით.</p>
      {form("date",0)}
    </div> : <p className="font-semibold">მიწოდების დღე · {dayLabel(delivery!.day!)}</p>)}
    {!!groups.length && <details>
      <summary className="cursor-pointer font-semibold">ტექნიკური მომსახურება და გარანტია · SMS შეხსენებები</summary>
      <p className="mt-2 text-sm text-ink-2">{staff
        ? "თარიღები გადაამოწმეთ კონკრეტული მოდელის რეგლამენტსა და საგარანტიო დოკუმენტში. SMS გაიგზავნება მხოლოდ მყიდველის მოთხოვნით."
        : "აირჩიეთ სასურველი შეხსენება. ნივთის მიღებისა და თარიღის დადასტურების შემდეგ, ვადის წინა კვირაში, შეკვეთაში მითითებულ ტელეფონზე ერთ SMS-ს მიიღებთ. შეხსენების გაუქმება აქვე შეგიძლიათ."}</p>
      {groups}
    </details>}
  </section>;
}
