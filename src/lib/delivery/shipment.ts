import { z } from "zod";
export const stateText = {
  received:"შეკვეთა მიღებულია",preparing:"მზადდება",transit:"გზაშია",delivered:"ჩაბარებულია",
  ready:"მზადაა გასატანად",collected:"გატანილია",returning:"ბრუნდება საწყობში",returned:"დაბრუნდა საწყობში",
  cancelled:"გაუქმებულია",part_delivered:"ნაწილობრივ ჩაბარებულია",part_collected:"ნაწილობრივ გატანილია",
  part_ready:"ნაწილობრივ მზადაა გასატანად",part_transit:"ნაწილობრივ გაგზავნილია"
} as const;
export const issueText = {
  address:"მისამართი გადასამოწმებელია. მაღაზია დაგიკავშირდებათ.",
  recipient:"მიმღებთან დაკავშირება ვერ მოხერხდა. გთხოვთ, დაუკავშირდეთ მაღაზიას.",
  transport:"ტრანსპორტის შეფერხებაა. შემდეგ ნაბიჯს მაღაზია შეგატყობინებთ.",
  weather:"ამინდმა მიწოდება შეაფერხა. შემდეგ ნაბიჯს მაღაზია შეგატყობინებთ."
};
export const refundText={requested:"დაბრუნება მოთხოვნილია",processing:"დაბრუნება მუშავდება",completed:"თანხის დაბრუნება დადასტურებულია",failed:"თანხის დაბრუნება ვერ შესრულდა"} as const;
export const deliverySnapshot = z.object({
  refunds:z.array(z.object({id:z.uuid(),amount:z.number().int().positive(),revision:z.number().int().positive(),state:z.enum(["requested","processing","completed","failed"])})).optional(),
  summary:z.enum(Object.keys(stateText) as [keyof typeof stateText,...(keyof typeof stateText)[]]),
  shipments:z.array(z.object({id:z.uuid(),revision:z.number().int().positive(),status:z.enum(["preparing","transit","delivered","ready","collected","returning","returned","cancelled"]),
    updated:z.string().datetime({offset:true}),issue:z.enum(["address","recipient","transport","weather"]).nullable(),
    items:z.array(z.object({product:z.string().nullable(),quantity:z.number().int().positive()}))}))
});
export type ShipmentSnapshot = z.infer<typeof deliverySnapshot>;
