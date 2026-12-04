"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { PanelView } from "@/lib/decisions/mega-panel";

interface Selection { view: PanelView; task?: string; brand?:string; modelId?:string }
interface PanelContext {
  selection: Selection | null;
  openPanel(view: PanelView, task?: string, brand?: string, modelId?: string): void;
  closePanel(): void;
}
const Ctx = createContext<PanelContext | null>(null);
export function CatalogPanelProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const openPanel = useCallback((view: PanelView, task?: string, brand?:string, modelId?:string) => setSelection({ view, task, brand, modelId }), []);
  const closePanel = useCallback(() => setSelection(null), []);
  const value = useMemo(() => ({ selection, openPanel, closePanel }), [selection, openPanel, closePanel]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useCatalogPanel() { return useContext(Ctx); }
