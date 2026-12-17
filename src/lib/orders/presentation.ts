import type { ShipmentSnapshot } from "@/lib/delivery/shipment";
import { paymentLabel } from "./settlement";

/** Customer-facing copy only. Order and payment transitions remain server-owned. */
export interface CustomerOrderPresentation {
  tone: "neutral" | "success" | "warning";
  title: string;
  detail: string;
  canRetryPayment: boolean;
  received: boolean;
}

/** A shipment can be marked ready with an unresolved issue. Keep the public badge and details in sync. */
export function pickupNotice(order: { status: string; deliveryMethod?: string; shipmentSnapshot?: ShipmentSnapshot | null }) {
  const snapshot = order.shipmentSnapshot;
  if (order.deliveryMethod !== "pickup" || !snapshot || !["new", "confirmed", "ready_for_pickup"].includes(order.status)) return null;
  if (snapshot.shipments.some(s => s.issue && (s.status === "ready" || s.status === "preparing"))) return "pickup_blocked";
  return snapshot.summary === "part_ready" ? "part_ready" : null;
}

export function customerOrderPresentation(order: {
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMethod?: string;
  deliveryFee?: number | null;
  total?: number;
  shipmentSnapshot?: ShipmentSnapshot | null;
}): CustomerOrderPresentation {
  const base = { canRetryPayment: false, received: false };
  const snapshot = order.shipmentSnapshot;
  const next = snapshot && !["received", "preparing"].includes(snapshot.summary)
    ? "გზავნილების მიმდინარე სტატუსს ქვემოთ ნახავთ."
    : order.deliveryMethod === "pickup"
      ? "მოსვლამდე დაელოდეთ შეტყობინებას „მზადაა გასატანად“ და შეგვითანხმეთ გატანის დრო."
      : "მიტანის თარიღს დაზუსტებისთანავე შეგატყობინებთ. გზავნილის სტატუსს ამ გვერდზე ნახავთ.";
  const label = paymentLabel({...order, total: order.total ?? 0, shipmentSnapshot: order.shipmentSnapshot ?? null});
  if (label === "refunded" || label === "partially_refunded") {
    const full = label === "refunded";
    return {...base, tone:"neutral", title: order.status === "cancelled" ? "შეკვეთა გაუქმებულია."
      : full ? "თანხა სრულად დაბრუნდა." : "თანხა ნაწილობრივ დაბრუნდა.",
      detail:full ? "თანხის დაბრუნება შესრულებულია. შეკვეთის დეტალები ქვემოთ არის შენახული."
        : "თანხის ნაწილი დაბრუნდა. დაბრუნებული თანხა და გადახდის დეტალები ქვემოთაა."};
  }
  if (label === "awaiting_receipt") return {...base,tone:"neutral",title:order.deliveryMethod === "pickup" ? "შეკვეთა გატანილია." : "შეკვეთა ჩაბარებულია.",
    detail:"მაღაზია თანხის მიღებას ცალკე ადასტურებს. თუ უკვე გადაიხადეთ, მეორედ გადახდა საჭირო არ არის."};
  const notice = pickupNotice(order);
  if (notice === "pickup_blocked") {
    return { ...base, tone:"warning", title:"შეკვეთის გატანა შეფერხდა.",
      detail:"საწყობში მისვლამდე დაგვიკავშირდით და მიუთითეთ შეკვეთის ნომერი." };
  }
  if (notice === "part_ready") {
    return { ...base, tone:"neutral", title:"შეკვეთის ნაწილი მზადაა გასატანად.",
      detail:"ქვემოთ ნახავთ, რომელი ნივთებია მზად. მოსვლამდე შეგვითანხმეთ გატანის დრო." };
  }
  switch (order.status) {
    case "cancelled":
      return { ...base, tone: "neutral", title: "შეკვეთა გაუქმებულია.",
        detail: order.paymentStatus === "paid" ? "გადახდისა და თანხის დაბრუნების დეტალებისთვის დაგვიკავშირდით და მიუთითეთ შეკვეთის ნომერი."
          : "ამ შეკვეთის შესრულება შეჩერებულია. ახალი შეკვეთისთვის შეგიძლიათ კატალოგში დაბრუნდეთ." };
    case "completed":
      return { ...base, tone: "success", title: "შეკვეთა დასრულებულია.", detail: "შეკვეთა შესრულებულია. პროდუქტებისა და გადახდის დეტალები ამ გვერდზეა შენახული." };
    case "ready_for_pickup":
      return { ...base, tone: "success", title: "შეკვეთა მზადაა გასატანად.", detail: "მოსვლამდე დაგვიკავშირდით და გატანის დრო შეგვითანხმეთ. გთხოვთ, მიუთითოთ შეკვეთის ნომერი." };
    case "shipped":
      return { ...base, tone: "success", title: "შეკვეთა გამოგზავნილია.", detail: "მიწოდების შესახებ კითხვებისთვის დაგვიკავშირდით და მიუთითეთ შეკვეთის ნომერი." };
    case "confirmed":
      return { ...base, tone: "success", title: "შეკვეთა დადასტურებულია.", detail: next };
    case "pending_payment": {
      const failed = order.paymentStatus === "failed";
      if (order.deliveryMethod === "delivery" && order.deliveryFee === null) {
        return { ...base, tone: "warning", title: "მიწოდების პირობები დასაზუსტებელია.",
          detail: "გადახდამდე საჭიროა სრული ღირებულების შეთანხმება. დაგვიკავშირდით და მიუთითეთ შეკვეთის ნომერი." };
      }
      return { ...base, tone: "warning", title: failed ? "გადახდა ვერ შესრულდა." : "შეკვეთა გადახდას ელოდება.",
        detail: failed ? "შეკვეთა შენახულია. შეგიძლიათ გადახდა ხელახლა სცადოთ ან გადახდის სხვა გზისთვის დაგვიკავშირდეთ."
          : "გადახდის დადასტურება ჯერ არ მიგვიღია. შეკვეთისა და გადახდის სტატუსი ქვემოთ ჩანს.",
        canRetryPayment: failed && (order.paymentMethod === "card" || order.paymentMethod === "installment") };
    }
    case "new":
      return { ...base, tone: "success", received: true, title: "გმადლობთ! შეკვეთა მიღებულია.",
        detail: order.paymentStatus === "paid"
          ? (order.paymentMethod === "installment" ? "ბანკმა განვადება დაადასტურა. " : "გადახდა მიღებულია. ") + next
          : next };
    default:
      return { ...base, tone: "neutral", title: "შეკვეთის ინფორმაცია", detail: "შეკვეთის მიმდინარე სტატუსი და დეტალები ქვემოთ ჩანს." };
  }
}
