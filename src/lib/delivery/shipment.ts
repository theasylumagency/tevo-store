import { z } from "zod";
export const stateText = {
  received:"შეკვეთა მიღებულია",preparing:"მზადდება",transit:"გზაშია",delivered:"ჩაბარებულია",
  ready:"მზადაა გასატანად",collected:"გატანილია",returning:"ბრუნდება საწყობში",returned:"დაბრუნდა საწყობში",
  cancelled:"გაუქმებულია",part_delivered:"ნაწილობრივ ჩაბარებულია",part_collected:"ნაწილობრივ გატანილია",
  part_ready:"ნაწილობრივ მზადაა გასატანად",part_transit:"ნაწილობრივ გაგზავნილია"
} as const;
export const issueText = {
  refused:"მიმღებმა ჩაბარებაზე უარი განაცხადა. შემდეგ ნაბიჯს მაღაზია შეგითანხმებთ.",
  road:"დანიშნულების ადგილამდე მისვლა შეფერხდა. მაღაზია დაგიკავშირდებათ.",
  other:"მიწოდება შეფერხდა. შემდეგ ნაბიჯს მაღაზია შეგატყობინებთ.",
  address:"მისამართი გადასამოწმებელია. მაღაზია დაგიკავშირდებათ.",
  recipient:"მიმღებთან დაკავშირება ვერ მოხერხდა. გთხოვთ, დაუკავშირდეთ მაღაზიას.",
  transport:"ტრანსპორტის შეფერხებაა. შემდეგ ნაბიჯს მაღაზია შეგატყობინებთ.",
  weather:"ამინდმა მიწოდება შეაფერხა. შემდეგ ნაბიჯს მაღაზია შეგატყობინებთ."
};
export const refundText={requested:"დაბრუნება მოთხოვნილია",processing:"დაბრუნება მუშავდება",completed:"თანხის დაბრუნება დადასტურებულია",failed:"თანხის დაბრუნება ვერ შესრულდა"} as const;
export const changeKindText={items:"ნივთების შეცვლა",address:"მისამართის შეცვლა",pickup:"თვითგატანაზე გადასვლა",cancellation:"შეკვეთის ან ნივთის გაუქმება"} as const;
export const changeStateText={approved:"მისამართის ცვლილება დამტკიცებულია",applied:"მისამართი შეცვლილია",submitted:"მოთხოვნა მიღებულია",reviewing:"განიხილება",contact:"მაღაზია დაგიკავშირდებათ",replacement:"საჭიროა ახალი შეკვეთა",declined:"მოთხოვნა უარყოფილია"} as const;
export const deliverySnapshot = z.object({
  cancellations:z.array(z.object({id:z.uuid(),product:z.string().nullable(),quantity:z.number().int().positive(),amount:z.number().int().nonnegative()})).optional(),
  changes:z.array(z.object({id:z.uuid(),revision:z.number().int().positive(),kind:z.enum(["items","address","pickup","cancellation"]),
    state:z.enum(["submitted","reviewing","contact","replacement","declined","approved","applied"])})).optional(),
  refunds:z.array(z.object({id:z.uuid(),amount:z.number().int().positive(),revision:z.number().int().positive(),state:z.enum(["requested","processing","completed","failed"])})).optional(),
  summary:z.enum(Object.keys(stateText) as [keyof typeof stateText,...(keyof typeof stateText)[]]),
  shipments:z.array(z.object({id:z.uuid(),revision:z.number().int().positive(),status:z.enum(["preparing","transit","delivered","ready","collected","returning","returned","cancelled"]),
    updated:z.string().datetime({offset:true}),issue:z.enum(["address","recipient","transport","weather","refused","road","other"]).nullable(),
    items:z.array(z.object({product:z.string().nullable(),quantity:z.number().int().positive()}))}))
});
export type ShipmentSnapshot = z.infer<typeof deliverySnapshot>;

type DeliveryOrder = { status: string; shipmentSnapshot: ShipmentSnapshot | null };

// A local cancellation takes effect before the next Khidi poll, including for forms already open.
export function deliveryCancelled(order: DeliveryOrder) {
  return order.status === "cancelled" || order.shipmentSnapshot?.summary === "cancelled";
}

/** Presentation only. Keep the original snapshot for financial history and the next sync. */
export function shipmentTracking(order: DeliveryOrder) {
  const snapshot = order.shipmentSnapshot;
  if (!snapshot || !deliveryCancelled(order)) return snapshot;
  return {
    ...snapshot,
    summary: "cancelled" as const,
    shipments: snapshot.shipments.map(s => {
      // Keep item details, handovers and return tracking. A superseded dispatch or pickup
      // instruction must not send a customer to the warehouse after cancellation.
      if (s.status === "preparing" || s.status === "transit" || s.status === "ready")
        return { ...s, status: null, issue: null };
      return s;
    }),
  };
}
