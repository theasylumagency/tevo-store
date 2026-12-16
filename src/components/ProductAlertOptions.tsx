import { connection } from "next/server";
import { productAlertOptions } from "@/lib/messaging/alerts";
import type { Product } from "@/lib/catalog/types";
import { ProductAlerts } from "./ProductAlerts";

export async function ProductAlertOptions({product}:{product:Product}) {
  await connection();
  const options=await productAlertOptions(product).catch(()=>null);
  return options ? <ProductAlerts key={product.id} productId={product.id} {...options}/> : null;
}
