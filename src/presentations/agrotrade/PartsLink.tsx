"use client";

import Link from "next/link";
import { useEquipment } from "@/components/badges/EquipmentSelection";
import { useCatalogPanel } from "@/components/decisions/CatalogPanelProvider";
import { reportDecisionEvent } from "@/lib/analytics/client";
import type { Machine } from "./selection";
import { Arrow } from "./Brand";
import css from "./store.module.css";

export function PartsLink({ machines }: { machines: Machine[] }) {
  const panel = useCatalogPanel();
  const { saved, active } = useEquipment();
  const byId = new Map(machines.map(m => [m.id, m]));
  const current = byId.get(active) ?? saved.map(id => byId.get(id)).find(Boolean);
  function open(id?: string) {
    panel?.openPanel("equipment", undefined, undefined, id);
    void reportDecisionEvent("mega_equipment");
  }
  const picker = <Link href="/choose/parts" className={current ? css.change : css.primary} onNavigate={event => {
    if (!panel) return;
    event.preventDefault();
    open();
  }}>{current ? "მოდელის შეცვლა" : "მოდელის არჩევა"} <Arrow/></Link>;
  if (!current) return <>
    <h2>რა ტექნიკა გაქვს?</h2>
    <p>აირჩიე ბრენდი და მოდელი, რომ შესაბამისი ნაწილები ნახო.</p>
    {picker}
  </>;
  return <div className={css.myMachine} key={current.id}>
    <span>{saved.includes(current.id) ? "შენი ტექნიკა" : "არჩეული ტექნიკა"}</span>
    <h2>{current.name}</h2>
    {[...new Set(current.parts.map(p => p.group))].map(group => {
      const parts = current.parts.filter(p => p.group === group);
      return <details key={group}>
        <summary>{group} ({parts.length})</summary>
        {parts.map(p => <Link key={p.slug} prefetch={false} href={"/p/" + p.slug}>{p.name} <Arrow diagonal/></Link>)}
      </details>;
    })}
    <button type="button" className={css.primary} onClick={() => open(current.id)}>ნაწილის მოძებნა <Arrow/></button>
    {picker}
  </div>;
}
