"use client";

import Link from "next/link";
import { useCatalogPanel } from "@/components/decisions/CatalogPanelProvider";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { Arrow } from "./Brand";
import css from "./store.module.css";

export function PartsLink() {
  const panel = useCatalogPanel();
  return <Link href="/choose/parts" className={css.primary} onNavigate={event => {
    if (!panel) return;
    event.preventDefault();
    panel.openPanel("equipment");
    void reportDecisionEvent("mega_equipment");
  }}>მოდელის არჩევა <Arrow/></Link>;
}
