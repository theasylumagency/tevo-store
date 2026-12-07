"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Installment decisions can arrive while the customer is in the bank's other tab. */
export function BankPaymentRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = setInterval(refresh, 12000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  return null;
}
