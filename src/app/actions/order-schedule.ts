"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { saveSchedule } from "@/lib/messaging/schedules";
import { getOrderForCustomer } from "@/lib/orders/service";

const fields = z.object({
  number: z.string().regex(/^[A-Z]{1,8}-\d{1,16}$/),
  kind: z.enum(["date","service","warranty"]),
  item: z.coerce.number().int().min(0).max(2147483647),
  revision: z.coerce.number().int().min(0).max(2147483647),
  action: z.enum(["confirm","subscribe","withdraw"]),
});

export async function changeOrderSchedule(token: string, previous: string, data: FormData) {
  const parsed = fields.safeParse(Object.fromEntries(data));
  if (!parsed.success) return "მონაცემების შენახვა ვერ მოხერხდა.";
  const fieldsToSave = parsed.data;
  const {action,number,kind} = fieldsToSave;
  let message: string;
  if (action === "confirm") {
    const actor = await requireAdmin();
    message = await saveSchedule({...fieldsToSave, action, actor:actor.label, day:String(data.get("day") ?? "")});
  } else {
    if (kind==="date" || typeof token!=="string" || !token || !(await getOrderForCustomer(number,token,false))) {
      return "შეკვეთა ვერ მოიძებნა.";
    }
    message = await saveSchedule({...fieldsToSave, action, token});
  }
  refresh();
  return message;
}
