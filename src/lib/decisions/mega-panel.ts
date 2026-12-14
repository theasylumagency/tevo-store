import { isShowcaseCatalog, hasStaffReservations, type Catalog, type Product, type RelationType } from "../catalog/types";
import type { CatalogSearchIndex, SearchDocument } from "../catalog/search";
import { decisionTasks, type DecisionTask } from "./tasks";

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
export function machineTypes(agrotrade = false) {
  return new Set(decisionTasks(agrotrade).filter(task => task.id !== "parts").flatMap(task => task.types));
}
export function equipmentOptions(index: CatalogSearchIndex, agrotrade = false): SearchDocument[] {
  const types = machineTypes(agrotrade);
  return index.products.filter(p => p.brandId && p.model?.trim() && types.has(p.typeId))
    .map(p => p.variantLabel ? { ...p, name: p.variantLabel } : p).sort((a,b)=>a.name.localeCompare(b.name,"ka"));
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
      const limit = need === "machine" && r.role === "machine" ? budget : null;
      const matching = all.filter(p => limit === null || (p.price !== null && p.price <= limit));
      const unknown = all.filter(p => p.price === null).length;
      const href = taxon.href + (limit === null ? "" : "?" + new URLSearchParams({ price_to: String(limit) }));
      // A transparent catalog-order sample, not ranking by margin or suitability.
      return [{ id, label: taxon.label, count: matching.length, unknown, href, previews: matching.slice(0,3) }];
    });
    return groups.length ? [{ role: r.role, label: ROLE_LABELS[r.role], groups }] : [];
  });
}
/** Price thresholds derived from actual visible machinery prices, rounded upwards. */
export function budgetThresholds(task: DecisionTask, index: CatalogSearchIndex): number[] {
  const prices=index.products.filter(p=>task.types.includes(p.typeId)&&p.price!==null&&Number.isFinite(p.price)&&p.price>0)
    .map(p=>p.price!).sort((a,b)=>a-b);
  if(!prices.length)return [];
  const step=(n:number)=>n<100?10:n<1000?100:n<10000?500:1000;
  return [...new Set([.25,.5,.75].map(q=>prices[Math.floor((prices.length-1)*q)]).map(n=>Math.ceil(n/step(n))*step(n)))].sort((a,b)=>a-b);
}
export function readBudget(raw: string): number | null | undefined {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export type EquipmentEvidence = "fits" | "same_size" | "parameter" | "related";
export interface EquipmentCandidate {
  id: string; name: string; href: string; type: string;
  browseOnly?: boolean;
  hideAvailability?: boolean;
  evidence: EquipmentEvidence; relation: RelationType | "parameter"; reason: string | null;
  slug: string; price: number | null; image: string | null; availability: Product["availability"]["status"];
}
export interface EquipmentResult {
  machine: { id: string; name: string; model: string; brand: string; href: string };
  candidates: EquipmentCandidate[];
}
export function canAddEquipment(candidate: Pick<EquipmentCandidate,"evidence"|"price"|"availability">) {
  return candidate.evidence==="fits" && candidate.price!==null && Number.isFinite(candidate.price) && candidate.price>0 &&
    (candidate.availability==="in_stock"||candidate.availability==="low_stock");
}
const COMPONENTS = new Set(["TRAILER", "AGRI_ATTACHMENT", "IRRIGATION_ACCESSORY", "TIRE", "TUBE", "WHEEL_RIM", "ENGINE", "SPARE_PART", "ACCESSORY", "CONSUMABLE"]);
export const isEquipmentComponent = (type: string) => COMPONENTS.has(type);
const RELATED: readonly RelationType[] = ["spare_part", "accessory", "consumable"];
const cleanReason = (reason?: string) => reason?.trim() || null;
/** Only explicit published relations. An accessory's fits -> exact machine ID
 * is direct catalog evidence; a machine's accessory/spare_part/consumable is
 * related but not proof of fit. same_size is never fit. No brand/type inference. */
export function equipmentResult(catalog: Catalog, id: string, availableMedia: ReadonlySet<string> = new Set(), agrotrade = false): EquipmentResult | null {
  const machine = catalog.products.find(p => p.id === id && p.visible && p.brand && p.model?.trim() && machineTypes(agrotrade).has(p.product_type));
  if (!machine || !machine.model || !machine.brand) return null;
  const candidates = new Map<string, EquipmentCandidate>();
  const rank: Record<EquipmentEvidence, number> = { fits: 4, same_size: 3, parameter: 2, related: 1 };
  const types = new Map(catalog.product_types.map(t => [t.id, t.name_plural]));
  const add = (p: Product, evidence: EquipmentEvidence, relation: RelationType | "parameter", reason?: string) => {
    if (!p.visible || p.id === machine.id || !COMPONENTS.has(p.product_type)) return;
    const current = candidates.get(p.id);
    if (current && rank[current.evidence] >= rank[evidence]) return;
    candidates.set(p.id, { id: p.id, name: p.name, href: "/p/" + p.slug, type: types.get(p.product_type) ?? p.product_type,
      evidence, relation, reason: cleanReason(reason), slug:p.slug,
      price:p.price.base !== null ? p.price.promo ?? p.price.base : null,
      image:(()=>{const m=p.media.find(m=>m.role==="main"&&availableMedia.has(m.file))??p.media.find(m=>availableMedia.has(m.file));return m?"/media/"+m.file:null;})(),
      ...(isShowcaseCatalog(catalog) && !hasStaffReservations(catalog) ? { browseOnly: true } : {}),
      ...(p.availability.source === "preview" ? { hideAvailability: true } : {}),
      availability:p.availability.status });
  };
  for (const p of catalog.products) {
    if (!p.visible || !COMPONENTS.has(p.product_type)) continue;
    const modelFacts=machine.reviewed_fitment, part=p.reviewed_fitment;
    if (modelFacts?.kind==="model" && part?.kind==="part") {
      const keys=(["engine","tire","axle"] as const).filter(key=>part[key]);
      // A known conflict disqualifies a parameter suggestion. An unknown remains unknown.
      if (!keys.some(key=>modelFacts[key] && modelFacts[key]!==part[key])) {
        const matches=keys.filter(key=>modelFacts[key]===part[key]);
        if (matches.includes("tire") && part.tire!=="რკინის ბორბლები" && ["TIRE","TUBE","WHEEL_RIM"].includes(p.product_type))
          add(p,"same_size","same_size","საბურავის ზომა · "+part.tire);
        else if (matches.includes("engine") || matches.includes("axle")) {
          const labels={engine:"ძრავის ოჯახი",axle:"ღერძი",tire:"საბურავის ზომა"};
          add(p,"parameter","parameter",matches.map(key=>labels[key]+" · "+part[key]).join(" / "));
        }
      }
    }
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
