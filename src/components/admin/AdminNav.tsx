"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { logoutAction } from "@/app/actions/admin";
import type { CatalogRole } from "@/lib/auth/admin";
import { AdminIcon, type AdminSymbol } from "./AdminIcon";
import { ThemeSwitch } from "./ThemeControls";

type Section = { href: string; title: string; icon: AdminSymbol; editor?: boolean };
const groups: { label: string; sections: Section[] }[] = [
  { label: "სამუშაო", sections: [
    { href: "/admin", title: "სამუშაო სივრცე", icon: "desk", editor: true },
    { href: "/admin/orders", title: "შეკვეთები", icon: "orders" },
    { href: "/admin/requests", title: "მოთხოვნები", icon: "requests" },
  ] },
  { label: "მაღაზია", sections: [
    { href: "/admin/catalog", title: "კატალოგი", icon: "catalog", editor: true },
    { href: "/admin/categories", title: "კატეგორიები", icon: "categories" },
    { href: "/admin/pricing", title: "ფასები", icon: "pricing" },
    { href: "/admin/badges", title: "პროდუქტის ბეიჯები", icon: "calendar" },
    { href: "/admin/voice", title: "მაღაზიის ხმა", icon: "voice", editor: true },
    { href: "/admin/homepage", title: "მთავარი გვერდი", icon: "homepage" },
  ] },
  { label: "მართვა", sections: [
    { href: "/admin/analytics", title: "ანალიტიკა", icon: "analytics" },
    { href: "/admin/team", title: "თანამშრომლები", icon: "team" },
    { href: "/admin/settings", title: "პარამეტრები", icon: "settings" },
  ] },
];

const countHints: Record<string, string> = {
  "/admin/orders": "ახალი შეკვეთა",
  "/admin/requests": "უპასუხო მოთხოვნა",
  "/admin/voice": "გადასახედი აღწერა",
  "/admin/catalog": "შეუმოწმებელი მონახაზი",
};

function Brand({ store }: { store: string }) {
  return <Link href="/admin" prefetch={false} className="admin-brand">
    <span className="admin-mark" aria-hidden="true">{store.slice(0, 1)}</span>
    <span><strong>{store}</strong><small>მართვის პანელი</small></span>
  </Link>;
}

/** Keeps the frame in place while the person and counts load. */
export function AdminNavFallback({ store }: { store: string }) {
  return <div className="admin-nav"><div className="admin-nav-top"><Brand store={store}/></div></div>;
}

export function AdminNav({ role, person, store, counts }: {
  role: CatalogRole; person?: string; store: string; counts: Record<string, number>;
}) {
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openAt === path;
  const [name, email] = person ? person.replace(/\)$/, "").split(" (") : [];
  return <nav className="admin-nav" aria-label="ადმინისტრაციის მენიუ" onKeyDown={event => {
    if (event.key === "Escape" && open) { setOpenAt(null); toggle.current?.focus(); }
  }}>
    <div className="admin-nav-top">
      <Brand store={store}/>
      <button className="admin-nav-toggle" ref={toggle} aria-expanded={open} aria-controls="admin-sections"
        onClick={() => setOpenAt(open ? null : path)}><AdminIcon name={open ? "close" : "menu"}/>მენიუ</button>
    </div>
    <div id="admin-sections" className="admin-nav-groups" data-open={open}>
      {groups.map(group => {
        const sections = group.sections.filter(s => role === "admin" || s.editor);
        return sections.length > 0 && <div key={group.label} className="admin-nav-group">
          <p>{group.label}</p>{sections.map(({ href, title, icon }) => {
            const active = path === href || href !== "/admin" && path.startsWith(href + "/");
            const count = counts[href] ?? 0;
            const hint = count > 0 ? "count" + href.replaceAll("/", "-") : undefined;
            return <Link key={href} prefetch={false} href={href} aria-current={active ? "location" : undefined}
              aria-describedby={hint} onClick={() => setOpenAt(null)}>
              <AdminIcon name={icon}/><span className="admin-nav-title">{title}</span>
              {hint && <><span className="admin-count" aria-hidden="true">{count > 99 ? "99+" : count}</span>
                <span id={hint} hidden>{count} {countHints[href]}</span></>}
            </Link>;
          })}
        </div>;
      })}
      <a className="admin-nav-store" href="/" target="_blank" rel="noopener">
        <AdminIcon name="external" size={18}/>მაღაზიის ნახვა<span className="sr-only"> (ახალ ჩანართში)</span></a>
      <div className="admin-session">
        <div className="admin-person">
          <span className="admin-avatar" aria-hidden="true">{(name ?? store).slice(0, 1)}</span>
          <span>{name && <strong>{name}</strong>}<small>{email ?? (role === "admin" ? "ადმინისტრატორი" : "რედაქტორი")}</small>
            {email && <small>{role === "admin" ? "ადმინისტრატორი" : "რედაქტორი"}</small>}</span>
        </div>
        <ThemeSwitch/>
        <form action={logoutAction}><button className="admin-logout"><AdminIcon name="exit" size={18}/>გასვლა</button></form>
      </div>
    </div>
  </nav>;
}
