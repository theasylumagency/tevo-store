import { currentTetri } from "@/lib/catalog/sale-model";
import type { Product } from "@/lib/catalog/types";
import type { SmsPreferences } from "./policy";

export type ProductAlertKind = "stock" | "price";

export function canRequestAlert(kind: ProductAlertKind, product: Product, prefs: SmsPreferences) {
  if (!prefs.enabled || prefs.disabled?.includes(kind) || !product.visible) return false;
  if (kind === "stock") return product.availability.status === "out_of_stock" && product.availability.source !== "preview";
  return product.price.base !== null && (currentTetri(product.price) ?? 0) > 0;
}

export function productAlertDue(kind: ProductAlertKind, product: Product, threshold: number | null) {
  const { status, source, available_to_sell: count } = product.availability;
  const price = currentTetri(product.price);
  if (!product.visible || source === "preview" || !["in_stock", "low_stock"].includes(status) ||
      count == null || count <= 0 || price === null || price <= 0 || product.price.base === null) return false;
  return kind === "stock" || (threshold !== null && price < threshold);
}

export type AlertView = {
  state: "pending" | "active" | "cancelled" | "expired" | "unavailable" | "finished";
  product?: string;
  kind?: ProductAlertKind;
  price?: string;
};
