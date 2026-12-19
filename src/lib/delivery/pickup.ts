import type { DeliveryMethod } from "@/config/store";
import type { DeliveryTariff, PickupPoint } from "./tariff";

export function pickupDetails(point: PickupPoint) {
  return [point.name, point.address, point.hours].filter(Boolean).join(" · ");
}

export interface PickupPolicy {
  tariff?: DeliveryTariff | null;
  /** Only the server can establish that a shop operates independently of Khidi. */
  localPickup?: boolean;
}

export function publishedPickupPoints(tariff?: DeliveryTariff | null) {
  return tariff?.pickupPoints?.filter(point => point.name.trim() && point.address.trim()) ?? [];
}

/** A missing quote or unavailable Khidi tariff must not re-enable standalone pickup. */
export function deliveryOptions(configured: DeliveryMethod[], policy: PickupPolicy | null,
                                preferred?: DeliveryMethod, savedPoint?: string) {
  const points = publishedPickupPoints(policy?.tariff);
  const local = policy?.localPickup === true && !policy.tariff;
  const methods = configured.filter(method => method !== "pickup" || local || points.length > 0);
  const selected = methods.find(method => method === preferred) ?? methods[0];
  const point = points.find(p => p.id === savedPoint);
  return {
    methods, selected, points,
    pickupUnavailable: configured.includes("pickup") && !methods.includes("pickup"),
    pointId: point?.id ?? "",
    needsPoint: selected === "pickup" && !local && !point,
  };
}
