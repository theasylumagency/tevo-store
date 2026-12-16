export interface PickupPoint {id:string;name:string;address:string;hours:string}
export type Zone = "near" | "standard" | "difficult";
export interface Destination {
  id: string;
  name: string;
  area: string;
  region: string;
  kind: string;
  unit?: string;
  zone: Zone;
  codes?: string[];
}
export type SelectedDestination = Omit<Destination,"codes"> & {postalCode?:string};
export interface DeliveryTariff {
  pickupPoints?: PickupPoint[];
  revision: number;
  thresholdMinor: number;
  feeMinor?: number;
  zonal?: {catalogVersion:string;fees:Record<Zone,number>};
  /** Only on a server-validated checkout/offer. Never part of the public tariff response. */
  destination?: SelectedDestination;
}

export function deliveryCharge(tariff: DeliveryTariff | null, subtotal: number,
  method: "delivery" | "pickup" = "delivery", zone?: Zone): number | null {
  if (method === "pickup") return 0;
  if (!tariff || !Number.isSafeInteger(subtotal) || subtotal < 0) return null;
  if (subtotal >= tariff.thresholdMinor) return 0;
  if (!tariff.zonal) return tariff.feeMinor ?? null;
  const fees = tariff.zonal.fees;
  const selected = tariff.destination?.zone ?? zone;
  if (selected) return fees[selected] ?? null;
  return fees.near === fees.standard && fees.near === fees.difficult ? fees.near : null;
}

/** Existing fulfillment labels render order.city. Keep municipality and unit for homonyms. */
export function localityLabel(d: SelectedDestination) {
  return [d.area !== d.name ? d.area : null, d.unit, d.kind + " " + d.name, d.postalCode]
    .filter(Boolean).join(", ");
}
