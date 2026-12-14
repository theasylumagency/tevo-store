"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useCatalogPanel } from "@/components/decisions/CatalogPanelProvider";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { Arrow } from "./Brand";
import css from "./paths.module.css";

export function PickerLink({ equipment = false, code, children, className }: {
  equipment?: boolean; code?: string; children: ReactNode; className?: string;
}) {
  const panel = useCatalogPanel();
  return <Link className={className} prefetch={false} href={equipment ? "/choose/parts" : "/choose"}
    aria-haspopup={panel ? "dialog" : undefined}
    onNavigate={event => {
      if (!panel) return;
      event.preventDefault();
      panel.openPanel(equipment ? "equipment" : "work", undefined, undefined, undefined, code);
      void reportDecisionEvent(equipment ? "mega_equipment" : "mega_work");
    }}>{children}</Link>;
}

function PathLabel({ kind, label, hint }: { kind: "plot" | "work" | "parts"; label: string; hint: string }) {
  return <>
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "plot" ? <>
        <path d="M3 22 18 14l15 8-15 9zM8 25l15-8m-10 11 15-8"/>
        <path d="M18 14C11 14 9 11 9 6c6 0 9 3 9 8Zm0 0C18 8 21 5 27 5c0 6-3 9-9 9Z" fill="var(--accent-soft)"/>
      </> : kind === "work" ? <>
        <rect x="5" y="6" width="26" height="25" rx="3"/><path d="m10 14 2.2 2.2L16 12m4 2h6m-16 9 2.2 2.2L16 21m4 2h6"/>
      </> : <>
        <circle cx="18" cy="18" r="5"/>
        <path d="m15 4 1-1h4l1 1 1 4 3 1 4-1 3 5-3 3v4l3 3-3 5-4-1-3 1-1 4-1 1h-4l-1-1-1-4-3-1-4 1-3-5 3-3v-4l-3-3 3-5 4 1 3-1z"/>
      </>}
    </svg>
    <span><strong>{label}</strong><small>{hint}</small></span><Arrow diagonal={kind==="plot"}/>
  </>;
}

export function FarmerPaths({ plot, work, parts }: { plot: boolean; work: boolean; parts: boolean }) {
  if (!plot && !work && !parts) return null;
  return <nav className={css.paths} aria-label="ტექნიკისა და ნაწილების შერჩევა" data-agro-paths="">
    {plot && <Link href="/choose/plot" prefetch={false}><PathLabel kind="plot" label="აღწერე ნაკვეთი" hint="შეარჩიე ტექნიკა ნაკვეთის მიხედვით"/></Link>}
    {work && <PickerLink><PathLabel kind="work" label="აირჩიე სამუშაო" hint="ნახე შესაბამისი ტექნიკა და ფასები"/></PickerLink>}
    {parts && <PickerLink equipment><PathLabel kind="parts" label="იპოვე ნაწილი" hint="მიუთითე შენი ტექნიკის მოდელი"/></PickerLink>}
  </nav>;
}
