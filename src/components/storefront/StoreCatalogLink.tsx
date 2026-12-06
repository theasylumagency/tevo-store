"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { RODO_CATALOG_HREF } from "@/config/presentation";

const CatalogDestination = createContext("/search");

export function RodoCatalogProvider({ children }: { children: ReactNode }) {
  return <CatalogDestination.Provider value={RODO_CATALOG_HREF}>{children}</CatalogDestination.Provider>;
}

export function StoreCatalogLink({ children, className, onNavigate }: {
  children: ReactNode; className: string; onNavigate?: () => void;
}) {
  const href = useContext(CatalogDestination);
  if (href === RODO_CATALOG_HREF) {
    return <a href={href} className={className} onClick={onNavigate && (event => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate();
    })}>{children}</a>;
  }
  return <Link href={href} className={className} onNavigate={onNavigate}>{children}</Link>;
}
