import { and,eq } from "drizzle-orm";
import { z } from "zod";
import { getDb,schema } from "@/db";
import { getStore } from "@/config/store";
import { contactGrant } from "@/lib/delivery/remote";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
export async function POST(req:Request) {
  if(req.headers.get("content-type")!=="text/plain;charset=UTF-8" && req.headers.get("content-type")!=="text/plain")
    return new Response(null,{status:400,headers});
  const reader=req.body?.getReader();
  if(!reader) return new Response(null,{status:400,headers});
  const bytes:number[]=[];
  while(true){const {done,value}=await reader.read(); if(done)break;
    if(bytes.length+value.length>43){await reader.cancel();return new Response(null,{status:400,headers});} bytes.push(...value);}
  const token=Buffer.from(bytes).toString("ascii");
  if(!/^[\w-]{43}$/.test(token)) return new Response(null,{status:404,headers});
  try {
    const validated=await contactGrant(token);
    const grant=z.object({request:z.uuid(),expires:z.coerce.date()}).parse(validated.data);
    const db=await getDb(),a=schema.showcaseCheckouts,o=schema.orders,store=getStore().id;
    const [row]=await db.select({name:o.customerName,phone:o.customerPhone,address:o.address,city:o.city,region:o.region}).from(a)
      .innerJoin(o,eq(o.id,a.orderId)).where(and(eq(a.fulfillmentId,grant.request),eq(a.storeKey,validated.store),
        eq(a.storeId,store),eq(o.storeId,store),eq(o.deliveryMethod,"delivery")));
    if(!row || grant.expires.getTime()<=Date.now()) return new Response(null,{status:404,headers});
    return Response.json({...row,expires:grant.expires},{headers});
  } catch {return new Response(null,{status:404,headers});}
}
