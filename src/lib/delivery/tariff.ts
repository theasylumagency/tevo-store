export interface PickupPoint {id:string;name:string;address:string;hours:string}
export interface DeliveryTariff {
  pickupPoints?: PickupPoint[];
  revision: number;
  thresholdMinor: number;
  feeMinor: number;
}

export function deliveryCharge(tariff: DeliveryTariff | null, subtotal: number, method: "delivery" | "pickup" = "delivery") {
  if (method === "pickup") return 0;
  if (!tariff) return null;
  return subtotal >= tariff.thresholdMinor ? 0 : tariff.feeMinor;
}
