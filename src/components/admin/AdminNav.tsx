"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { logoutAction } from "@/app/actions/admin";
import type { CatalogRole } from "@/lib/auth/admin";
import { AdminIcon, type AdminSymbol } from "./AdminIcon";

type Section = { href: string; title: string; icon: AdminSymbol; editor?: boolean };
const groups: { label: string; sections: Section[] }[] = [
  { label: "სამუშაო", sections: [
    { href: "/admin", title: "სამუშაო სივრცე", icon: "desk", editor: true },
    { href: "/admin/requests", title: "მოთხოვნები", icon: "requests" },
    { href: "/admin/orders", title: "შეკვეთები", icon: "orders" },
  ] },
  { label: "მაღაზია", sections: [
    { href: "/admin/catalog", title: "კატალოგი", icon: "catalog", editor: true },
    { href: "/admin/badges", title: "პროდუქტის ბეიჯები", icon: "calendar" },
    { href: "/admin/pricing", title: "ფასები", icon: "pricing" },
    { href: "/admin/voice", title: "მაღაზიის ხმა", icon: "voice", editor: true },
    { href: "/admin/homepage", title: "მთავარი გვერდი", icon: "homepage" },
  ] },
  { label: "მართვა", sections: [
    { href: "/admin/analytics", title: "ანალიტიკა", icon: "analytics" },
    { href: "/admin/team", title: "თანამშრომლები", icon: "team" },
    { href: "/admin/settings", title: "პარამეტრები", icon: "settings" },
  ] },
];

export function AdminNav({ role, name }: { role: CatalogRole; name?: string }) {
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openAt === path;
  return <nav className="admin-nav" aria-label="ადმინისტრაციის მენიუ" onKeyDown={event => {
    if (event.key === "Escape" && open) { setOpenAt(null); toggle.current?.focus(); }
  }}>
    <button className="admin-nav-toggle" ref={toggle} aria-expanded={open} aria-controls="admin-sections"
      onClick={() => setOpenAt(open ? null : path)}><AdminIcon name="menu"/>მენიუ</button>
    <div id="admin-sections" className="admin-nav-groups" data-open={open}>
      {groups.map(group => {
        const sections = group.sections.filter(s => role === "admin" || s.editor);
        return sections.length > 0 && <div key={group.label} className="admin-nav-group">
          <p>{group.label}</p>{sections.map(({ href, title, icon }) => {
            const active = path === href || href !== "/admin" && path.startsWith(href + "/");
            return <Link key={href} prefetch={false} href={href} aria-current={active ? "location" : undefined}
              onClick={() => setOpenAt(null)}><AdminIcon name={icon}/>{title}</Link>;
          })}
        </div>;
      })}
      <div className="admin-session">{name && <p>{name}</p>}<p>{role === "admin" ? "ადმინისტრატორი" : "რედაქტორი"}</p>
        <form action={logoutAction}><button><AdminIcon name="exit"/>გასვლა</button></form>
      </div>
    </div>
  </nav>;
}
