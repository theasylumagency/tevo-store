import { Suspense } from "react";
import { AdminNav, AdminNavFallback } from "@/components/admin/AdminNav";
import { ThemeWelcome } from "@/components/admin/ThemeControls";
import { getStore } from "@/config/store";
import { currentStaff } from "@/lib/auth/admin";
import { readWorkdesk } from "@/lib/admin/workdesk";
import { requestTime } from "@/lib/homepage/cache";

async function Navigation() {
  const actor = await currentStaff();
  if (!actor) return null;
  // Counts are a hint in the menu; the workspace page shows the full picture.
  const desk = await readWorkdesk(actor.role, await requestTime()).catch(() => null);
  const counts = {
    "/admin/orders": desk?.commercial?.newOrders ?? 0,
    "/admin/requests": (desk?.commercial?.newRequests ?? 0) + (desk?.commercial?.underReview ?? 0),
    "/admin/voice": desk?.voice.reduce((sum, group) => sum + group.total, 0) ?? 0,
    "/admin/catalog": desk?.drafts ?? 0,
  };
  return <AdminNav role={actor.role} person={actor.id ? actor.label : undefined} store={getStore().name} counts={counts}/>;
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-body">
    <aside className="admin-aside"><Suspense fallback={<AdminNavFallback store={getStore().name}/>}><Navigation /></Suspense></aside>
    <main id="admin-content" tabIndex={-1}>{children}</main>
    <ThemeWelcome/>
  </div>;
}
