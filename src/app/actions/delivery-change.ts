"use server";
import { and,eq } from "drizzle-orm";
import { z } from "zod";
import { getDb,schema } from "@/db";
import { getStore } from "@/config/store";
import { requireAdmin } from "@/lib/auth/admin";
import { deliveryResource } from "@/lib/delivery/remote";
import { changeKindText } from "@/lib/delivery/shipment";
import { getOrderAdmin,getOrderForCustomer } from "@/lib/orders/service";

const inputSchema=z.object({id:z.uuid(),number:z.string().regex(/^[A-Z]{1,8}-\d{1,16}$/),
  kind:z.enum(["items","address","pickup","cancellation"]),note:z.string().trim().min(3).max(500)});
export async function submitDeliveryChange(source:"staff"|"customer",token:string,previous:string,data:FormData) {
  const actor=source==="staff" ? await requireAdmin() : null;
  const input=inputSchema.safeParse(Object.fromEntries(data));
  if(!input.success)return "მიუთითეთ მოთხოვნის ტიპი და მოკლე აღწერა.";
  const {id,number,kind,note}=input.data;
  const detail=actor ? await getOrderAdmin(number) : await getOrderForCustomer(number,token,false);
  if(!detail || detail.order.storeId!==getStore().id)return "შეკვეთა ვერ მოიძებნა.";
  const db=await getDb(),{orders,orderEvents,showcaseCheckouts}=schema;
  try {
    return await db.transaction(async tx=>{
      const [order]=await tx.select().from(orders).where(and(eq(orders.id,detail.order.id),eq(orders.storeId,getStore().id))).for("update");
      const [binding]=await tx.select().from(showcaseCheckouts).where(and(eq(showcaseCheckouts.orderId,order.id),
        eq(showcaseCheckouts.storeId,order.storeId),eq(showcaseCheckouts.state,"accepted")));
      if(!binding?.fulfillmentId)return "შეკვეთის ცვლილებისთვის დაუკავშირდით მაღაზიას.";
      const event="delivery_change_"+id;
      const [existing]=await tx.select().from(orderEvents).where(and(eq(orderEvents.orderId,order.id),eq(orderEvents.type,event)));
      if(existing)return "თქვენი მოთხოვნა მიღებულია.";
      const result=await deliveryResource(new URLSearchParams(),binding.storeKey,tx,{action:"request_change",id,request:binding.fulfillmentId,kind,source:actor?"staff":"customer"});
      if(!z.object({id:z.literal(id)}).safeParse(result).success)throw new Error("Change not acknowledged");
      await tx.insert(orderEvents).values({orderId:order.id,type:event,actor:actor?.label??"customer",note:changeKindText[kind]+" · "+note});
      await tx.update(showcaseCheckouts).set({deliveryCheckedAt:null}).where(eq(showcaseCheckouts.id,binding.id));
      return "თქვენი მოთხოვნა მიღებულია. პასუხი შეკვეთის გვერდზე გამოჩნდება.";
    });
  } catch {return "მოთხოვნა ვერ დადასტურდა. თუ წინა მოთხოვნა განხილვაშია, დაელოდეთ პასუხს. სხვა შემთხვევაში სცადეთ ხელახლა.";}
}
