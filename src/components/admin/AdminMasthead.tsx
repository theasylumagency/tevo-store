import { getStore } from "@/config/store";

/** Store identity for pages outside the workspace (sign-in, account activation). */
export function AdminMasthead() {
  return <header className="admin-masthead"><span className="admin-mark" aria-hidden="true">{getStore().shortName.slice(0, 1)}</span>
    <span><strong>{getStore().name}</strong><small>მართვის პანელი</small></span></header>;
}
