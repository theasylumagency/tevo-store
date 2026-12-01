import type { Product } from "@/lib/catalog/types";
import type { PriceRule } from "@/lib/catalog/publication";
import { formatNumber } from "@/lib/money";
export const priceText = (amount: number | null) => amount === null ? "შეთანხმებით" : formatNumber(amount) + " ₾";
export const ruleText = (rule: PriceRule | null | undefined) =>
  rule ? "+" + formatNumber(rule.amount / 100) + (rule.kind === "fixed" ? " ₾" : "%") : "დანამატის გარეშე";
export const dateText = (date: Date) => new Intl.DateTimeFormat("ka-GE", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tbilisi",
}).format(date);

export function stockText(stock: Product["availability"]) {
  if (stock.available_to_sell != null) return stock.available_to_sell + " ც.";
  return { in_stock: "მარაგშია", low_stock: "მცირე ნაშთი", out_of_stock: "ამოწურულია", confirm_with_store: "დასაზუსტებელია" }[stock.status];
}
