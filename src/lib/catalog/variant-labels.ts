import type { Product } from "./types";
import { formatSpec } from "./product-presentation";

/** Distinguish identical public names using a shared, published spec. Never change the product ID or model. */
export function variantLabels(products: Product[]) {
  const groups = new Map<string,Product[]>();
  const labels = new Map<string,string>();
  for (const p of products) {
    if (!p.visible) continue;
    const key = p.product_type + "/" + p.name.trim().toLowerCase().replace(/\s+/g, " ");
    const group = groups.get(key) ?? [];
    group.push(p);
    groups.set(key,group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const key of ["fuel_tank_l", "working_width_cm", "wheel_size", "power_hp", "weight_kg"]) {
      const facts = group.map(p=>p.specs.find(s=>s.key===key && s.value.trim()));
      if (facts.some(f=>!f) || new Set(facts.map(f=>formatSpec(f!))).size !== group.length) continue;
      facts.forEach((s,i)=>labels.set(group[i].id, group[i].name + " · " + s!.label + " " + formatSpec(s!)));
      break;
    }
  }
  return labels;
}
