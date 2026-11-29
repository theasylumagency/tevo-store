import type { Catalog, Product, RelationType } from "../catalog/types";
import type { CatalogSearchIndex, SearchDocument } from "../catalog/search";
import { DECISION_TASKS, type DecisionTask } from "./tasks";

export type PanelView = "categories" | "work" | "equipment";
export const PANEL_VIEWS: readonly PanelView[] = ["categories", "work", "equipment"];
export type WorkNeed = "all" | "machine" | "existing";
export type WorkRole = "machine" | "attachments" | "maintenance";
const ROLE_LABELS: Record<WorkRole, string> = {
  machine: "ძირითადი ტექნიკა", attachments: "სამუშაო დანადგარები და აღჭურვილობა", maintenance: "მოვლა და ნაწილები",
};
// Broad browsing scopes, not a claim that every item is needed or compatible.
const secondary: Record<string, Partial<Record<WorkRole, readonly string[]>>> = {
  soil: { attachments: ["AGRI_ATTACHMENT"], maintenance: ["TIRE", "TUBE", "WHEEL_RIM"] },
  water: { attachments: ["IRRIGATION_ACCESSORY"] },
  parts: { attachments: ["AGRI_ATTACHMENT", "IRRIGATION_ACCESSORY", "ACCESSORY"], maintenance: ["SPARE_PART", "TIRE", "TUBE", "WHEEL_RIM", "ENGINE", "CONSUMABLE"] },
};
export function machineTypes() {
  return new Set(DECISION_TASKS.filter(task => task.id !== "parts").flatMap(task => task.types));
}
export function equipmentOptions(index: CatalogSearchIndex): SearchDocument[] {
  const types = machineTypes();
  return index.products.filter(p => p.brandId && p.model?.trim() && types.has(p.typeId)).sort((a,b)=>a.name.localeCompare(b.name,"ka"));
}
export function workGroups(task: DecisionTask, index: CatalogSearchIndex, need: WorkNeed, budget: number | null) {
  const roles: { role: WorkRole; types: readonly string[] }[] = [
    { role: "machine", types: task.id === "parts" ? [] : task.types },
    { role: "attachments", types: secondary[task.id]?.attachments ?? [] },
    { role: "maintenance", types: secondary[task.id]?.maintenance ?? [] },
  ];
  return roles.filter(r => need === "all" || (need === "machine" ? r.role === "machine" : r.role !== "machine")).flatMap(r => {
    const groups = r.types.flatMap(id => {
      const taxon = index.types.find(t => t.id === id);
      if (!taxon) return [];
      const all = index.products.filter(p => p.typeId === id);
      const count = all.filter(p => budget === null || (p.price !== null && p.price <= budget)).length;
      const unknown = all.filter(p => p.price === null).length;
      const href = taxon.href + (budget === null ? "" : "?" + new URLSearchParams({ price_to: String(budget) }));
      return [{ id, label: taxon.label, count, unknown, href }];
    });
    return groups.length ? [{ role: r.role, label: ROLE_LABELS[r.role], groups }] : [];
  });
}
export function readBudget(raw: string): number | null | undefined {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export type EquipmentEvidence = "fits" | "same_size" | "related";
export interface EquipmentCandidate {
  id: string; name: string; href: string; type: string;
  evidence: EquipmentEvidence; relation: RelationType; reason: string | null;
}
export interface EquipmentResult {
  machine: { id: string; name: string; model: string; brand: string; href: string };
  candidates: EquipmentCandidate[];
}
const COMPONENTS = new Set(["TRAILER", "AGRI_ATTACHMENT", "IRRIGATION_ACCESSORY", "TIRE", "TUBE", "WHEEL_RIM", "ENGINE", "SPARE_PART", "ACCESSORY", "CONSUMABLE"]);
const RELATED: readonly RelationType[] = ["spare_part", "accessory", "consumable"];
const cleanReason = (reason?: string) => reason?.trim() || null;
/** Only explicit published relations. An accessory's fits -> exact machine ID
 * is direct catalog evidence; a machine's accessory/spare_part/consumable is
 * related but not proof of fit. same_size is never fit. No brand/type inference. */
export function equipmentResult(catalog: Catalog, id: string): EquipmentResult | null {
  const machine = catalog.products.find(p => p.id === id && p.visible && p.brand && p.model?.trim() && machineTypes().has(p.product_type));
  if (!machine || !machine.model || !machine.brand) return null;
  const candidates = new Map<string, EquipmentCandidate>();
  const rank: Record<EquipmentEvidence, number> = { fits: 3, same_size: 2, related: 1 };
  const types = new Map(catalog.product_types.map(t => [t.id, t.name_plural]));
  const add = (p: Product, evidence: EquipmentEvidence, relation: RelationType, reason?: string) => {
    if (!p.visible || p.id === machine.id || !COMPONENTS.has(p.product_type)) return;
    const current = candidates.get(p.id);
    if (current && rank[current.evidence] >= rank[evidence]) return;
    candidates.set(p.id, { id: p.id, name: p.name, href: "/p/" + p.slug, type: types.get(p.product_type) ?? p.product_type,
      evidence, relation, reason: cleanReason(reason) });
  };
  for (const p of catalog.products) {
    if (!p.visible || !COMPONENTS.has(p.product_type)) continue;
    for (const r of p.relations) {
      if (r.product_id !== machine.id) continue;
      if (r.type === "fits") add(p, "fits", r.type, r.reason);
      else if (r.type === "same_size") add(p, "same_size", r.type, r.reason);
    }
  }
  const byId = new Map(catalog.products.map(p => [p.id, p]));
  for (const r of machine.relations) {
    const p = byId.get(r.product_id);
    if (!p) continue;
    if (r.type === "same_size") add(p, "same_size", r.type, r.reason);
    else if (RELATED.includes(r.type)) add(p, "related", r.type, r.reason);
  }
  return { machine: { id: machine.id, name: machine.name, model: machine.model, brand: catalog.brands.find(b => b.id === machine.brand)?.name ?? machine.brand, href: "/p/" + machine.slug },
    candidates: [...candidates.values()].sort((a,b) => rank[b.evidence] - rank[a.evidence] || a.name.localeCompare(b.name, "ka")) };
}
