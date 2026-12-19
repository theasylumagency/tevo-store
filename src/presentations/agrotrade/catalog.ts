import type { NavigationCategory } from "@/components/StoreNavigation";
import type { Product } from "@/lib/catalog/types";
import type { regionPhotos } from "./regionPhotos";

type Scene = { file: keyof typeof regionPhotos; place: string; point: [number, number]; type: string; caption: string; focus: string };
const scenes: Partial<Record<string, Scene>> = {
  AGRI_MACHINERY: { file: "kakheti", place: "კახეთი", point: [102, 42], type: "MOTOBLOCK", caption: "ვენახში რიგებს შორის მიწის დამუშავება", focus: "51%" },
  FARM_EQUIPMENT: { file: "samtskhe", place: "სამცხე-ჯავახეთი", point: [60, 50], type: "FEED_MILL", caption: "ფერმერი მარცვლეულს ფქვავს", focus: "56%" },
  SPRAYING_IRRIGATION: { file: "kvemo-kartli", place: "ქვემო ქართლი", point: [86, 52], type: "WATER_PUMP", caption: "ტუმბო არხიდან წყალს იღებს და ბოსტანს რწყავს", focus: "60%" },
  GARDEN_FORESTRY: { file: "adjara", place: "აჭარა", point: [40, 49], type: "BRUSHCUTTER", caption: "ბალახის თიბვა მდინარის პირას", focus: "59%" },
  ATV_TRANSPORT: { file: "racha", place: "რაჭა", point: [59, 26], type: "ATV", caption: "კვადროციკლი მთის სოფელში", focus: "53%" },
  TIRES_WHEELS: { file: "shida-kartli", place: "შიდა ქართლი", point: [73, 39], type: "TIRE", caption: "ხელოსანი მოტობლოკის საბურავს ამოწმებს", focus: "59%" },
  SPARE_PARTS_ACCESSORIES: { file: "imereti", place: "იმერეთი", point: [54, 35], type: "SPARE_PART", caption: "ძრავის ნაწილის შემოწმება სახელოსნოში", focus: "48%" },
  WORKSHOP_CONSTRUCTION: { file: "guria", place: "გურია", point: [40, 41], type: "WELDER", caption: "ხელოსანი ლითონის ჩარჩოს ამოწმებს", focus: "41%" },
};

export function catalogPage(category: NavigationCategory, children: NavigationCategory[] = [], fallbackPhoto?: string) {
  // An independently chosen cover has no associated region or documented subject.
  const scene = category.photo ? undefined : scenes[category.id];
  const href = "/catalog/" + category.slug;
  // The picture determines the first shortcut only. The cover always opens the whole category.
  const pictured = category.types.find(t => t.id === scene?.type);
  const types = pictured ? [pictured, ...category.types.filter(t => t !== pictured)] : category.types;
  return {
    id: category.id, name: category.name, count: category.count, href, scene,
    photo: scene ? undefined : category.photo ?? fallbackPhoto,
    types: children.length
      ? children.map(c => ({ name: c.name, count: c.count, href: "/catalog/" + c.slug }))
      : types.map(t => ({ name: t.name, count: t.count, href: href + "/" + t.slug })),
  };
}

export function tireSizes(products: Product[]) {
  // Use the listing's exact facet values. An equal dimension alone never proves fitment.
  const sizes = new Set<string>();
  for (const p of products) {
    const size = p.attributes.tire_size;
    if (p.visible && p.product_type === "TIRE" && typeof size === "string" && size.trim()) sizes.add(size);
  }
  return [...sizes].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}
