"use client";
import { useEffect } from "react";
import { useCart } from "./CartProvider";
import { useRouter } from "next/navigation";

/** Installment decisions can arrive while the customer is in the bank's other tab. */
export function BankPaymentRefresh({watchBank, paymentStatus}: {watchBank:boolean; paymentStatus:string}) {
  const router = useRouter();
  const {refreshCheckout} = useCart();
  useEffect(() => { refreshCheckout(); }, [refreshCheckout,paymentStatus]);
  useEffect(() => {
    if (!watchBank) return;
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = setInterval(refresh, 12000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router,watchBank]);
  return null;
}
