"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { formatPrice } from "@/lib/format";
import { t } from "@/i18n";
import { reportDecisionEvent } from "@/lib/analytics/client";
import type { SearchDocument } from "@/lib/catalog/search";
import { canAddEquipment, type EquipmentCandidate } from "@/lib/decisions/mega-panel";
import css from "./mega-panel.module.css";

type CardData=Pick<SearchDocument,"id"|"slug"|"name"|"price"|"image"|"availability"|"hideAvailability"> & {browseOnly?:boolean};
function Photo({src,name}:{src:string|null;name:string}) {
  const [failed,setFailed]=useState(false);
  return <div className={css.productPhoto}>
    {src&&!failed?<Image src={src} alt={name} fill sizes="100px" loading="lazy" onError={()=>setFailed(true)}/>:<span>ფოტო არ არის</span>}
  </div>;
}
export function PanelProductCard({product, evidence, maxQuantity, close}:{product:CardData; evidence?:EquipmentCandidate["evidence"];maxQuantity:number;close:()=>void}) {
  const cart=useCart();
  const inCart=cart.items.find(item=>item.productId===product.id)?.qty??0;
  const canAdd=!product.browseOnly&&evidence!==undefined&&canAddEquipment({...product,evidence});
  return <article className={css.productCard} data-testid="panel-product" data-evidence={evidence} data-product-id={product.id}>
    <Link href={"/p/"+product.slug} onNavigate={close} className={css.productTop}>
      <Photo key={product.image??product.id} src={product.image} name={product.name}/>
      <div className={css.productInfo}><h5>{product.name}</h5>
        <strong>{formatPrice(product.price)??t("price.on_request")}</strong>
        {!product.hideAvailability && <span className={css.productStock} data-status={product.availability}>{t(`product.availability.${product.availability}`)}</span>}
      </div>
    </Link>
    <div className={css.productActions}>
      <Link href={"/p/"+product.slug} onNavigate={close} className={css.productDetails}>დეტალები</Link>
      {canAdd&&<button type="button" className={css.productBuy} data-testid="panel-add-to-cart" disabled={!cart.ready||inCart>=maxQuantity}
        onClick={()=>{if(!cart.ready||inCart>=maxQuantity)return;cart.add({productId:product.id,slug:product.slug,name:product.name,price:product.price,image:product.image},1);void reportDecisionEvent("cart_add");}}>
        {inCart>=maxQuantity?"ლიმიტი მიღწეულია":"კალათაში დამატება"}</button>}
      {canAdd&&inCart>0&&<Link href="/cart" onNavigate={close} className={css.productDetails}>კალათაში · {inCart} ც.</Link>}
      {evidence!==undefined&&(!canAdd)&&<Link href={"/request?product="+encodeURIComponent(product.id)} onNavigate={close} className={css.productDetails}>პირობების დაზუსტება</Link>}
    </div>
  </article>;
}
