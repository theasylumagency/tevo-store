import { variantLabels } from "@/lib/catalog/variant-labels";
import { tbilisiDay } from "@/lib/badges/model";
import type { Product } from "@/lib/catalog/types";
import { isEquipmentComponent, machineTypes } from "@/lib/decisions/mega-panel";

const group = (type: string) => {
  if (["TIRE", "TUBE", "WHEEL_RIM"].includes(type)) return "საბურავები და დისკები";
  if (["AGRI_ATTACHMENT", "TRAILER"].includes(type)) return "დანადგარები";
  return "ნაწილები";
};
type Part = { slug: string; name: string; group: string };
export type Machine = { id: string; name: string; parts: Part[] };

/** An exact published part → machine link is required. Sizes and model codes alone cannot establish fit. */
export function machineMenu(products: Product[], sourceKind: string) {
  const types = machineTypes();
  const labels = variantLabels(products);
  const models = new Map<string, Machine>();
  for (const p of products) {
    if (p.visible && p.brand && p.model?.trim() && types.has(p.product_type)) {
      models.set(p.id, { id: p.id, name: labels.get(p.id) ?? p.name, parts: [] });
    }
  }
  if (sourceKind === "khidi_api") {
    for (const p of products) {
      if (!p.visible || !isEquipmentComponent(p.product_type)) continue;
      const ids = new Set(p.relations.filter(r => r.type === "fits").map(r => r.product_id));
      for (const id of ids) {
        models.get(id)?.parts.push({ slug: p.slug, name: p.name, group: group(p.product_type) });
      }
    }
  }
  return [...models.values()];
}

const guides = {
  soil: { type: "MOTOBLOCK", title: "როგორ შევარჩიოთ მოტობლოკი?", href: "/choose/soil",
    copy: "გამოთვალე, რა სიგანე გრჩება რიგებს შორის ან რამდენი გავლა დაგჭირდება ღია ნაკვეთზე. შეადარე მოდელების ფასი და წონა." },
  spray: { type: "SPRAYER", title: "რა მოცულობის შემასხურებელი გჭირდება?", href: "/choose/spray",
    copy: "შეადარე ავზის მოცულობა, სავსე აპარატის წონა და მცენარეების სიმაღლე." },
  water: { type: "WATER_PUMP", title: "როგორ შევარჩიოთ წყლის ტუმბო?", href: "/choose/water",
    copy: "გაზომე წყაროსა და ნაკვეთს შორის მანძილი და სიმაღლის სხვაობა. შემდეგ შეადარე ტუმბოების წარმადობა." },
  harvest: { type: "FEED_MILL", title: "როგორ შევარჩიოთ მარცვლეულის საფქვავი?", href: "/catalog/farm-equipment/feed-mill",
    copy: "დღეში რამდენ კილოგრამ მარცვლეულს ამუშავებ? შეადარე საათობრივი წარმადობა, დაფქვის ზომა და კვების წყარო." },
} as const;

export function seasonAt(now: number) {
  const month = Number(tbilisiDay(now).slice(5,7));
  return month >= 4 && month <= 5 ? guides.spray : month >= 6 && month <= 8 ? guides.water :
    month >= 9 && month <= 10 ? guides.harvest : guides.soil;
}
