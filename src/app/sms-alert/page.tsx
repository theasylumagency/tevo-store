import { getStore } from "@/config/store";
import { AlertManagement } from "@/components/ProductAlerts";
import ui from "@/components/storefront/foundation.module.css";

export const metadata = {
  title:"ერთჯერადი SMS", robots:{ index:false,follow:false }, referrer:"no-referrer" as const,
};

export default function ProductAlertPage() {
  return <main className="mx-auto my-10 w-full max-w-xl px-4">
    <div className={ui.panel}>
      <h1 className="mb-6 text-xl font-bold">{getStore().shortName} · ერთჯერადი SMS</h1>
      <AlertManagement />
    </div>
  </main>;
}
