import type { NavigationCategory } from "@/components/StoreNavigation";
import type { Product } from "@/lib/catalog/types";
import { homeEligible, homePrice } from "@/lib/homepage/selection";
import { formatPrice } from "@/lib/format";
import type { regionPhotos } from "./regionPhotos";

type Scene = { file: keyof typeof regionPhotos; place: string; point: [number, number]; type: string; caption: string; focus: string };
const scenes: Partial<Record<string, Scene>> = {
  AGRI_MACHINERY: { file: "kakheti", place: "კახეთი", point: [102, 42], type: "MOTOBLOCK", caption: "ვენახში რიგებს შორის მიწის დამუშავება", focus: "51%" },
  FARM_EQUIPMENT: { file: "samtskhe", place: "სამცხე-ჯავახეთი", point: [60, 50], type: "FEED_MILL", caption: "ფერმერი მარცვლეულს ფქვავს", focus: "56%" },
  SPRAYING_IRRIGATION: { file: "kvemo-kartli", place: "ქვემო ქართლი", point: [86, 52], type: "WATER_PUMP", caption: "წყლის ტუმბო სარწყავ არხთან", focus: "52%" },
  GARDEN_FORESTRY: { file: "adjara", place: "აჭარა", point: [40, 49], type: "BRUSHCUTTER", caption: "ბალახის თიბვა მდინარის პირას", focus: "59%" },
  ATV_TRANSPORT: { file: "racha", place: "რაჭა", point: [59, 26], type: "ATV", caption: "კვადროციკლი მთის სოფელში", focus: "53%" },
  TIRES_WHEELS: { file: "shida-kartli", place: "შიდა ქართლი", point: [73, 39], type: "TIRE", caption: "ხელოსანი მოტობლოკის საბურავს ამოწმებს", focus: "59%" },
  SPARE_PARTS_ACCESSORIES: { file: "imereti", place: "იმერეთი", point: [54, 35], type: "SPARE_PART", caption: "ძრავის ნაწილის შემოწმება სახელოსნოში", focus: "48%" },
  WORKSHOP_CONSTRUCTION: { file: "guria", place: "გურია", point: [40, 41], type: "WELDER", caption: "ხელოსანი ლითონის ჩარჩოს ამოწმებს", focus: "41%" },
};

function priceRange(products: Product[]) {
  const prices = products.filter(homeEligible).map(homePrice).filter((v): v is number => v !== null);
  if (!prices.length) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? formatPrice(low) : formatPrice(low) + " – " + formatPrice(high);
}

export function catalogPage(category: NavigationCategory, products: Product[]) {
  const scene = scenes[category.id];
  const feature = category.types.find(t => t.id === scene?.type);
  const href = "/catalog/" + category.slug;
  return {
    id: category.id, name: category.name, count: category.count, href,
    feature: feature && { title: feature.name, href: href + "/" + feature.slug, count: feature.count },
    prices: feature ? priceRange(products.filter(p => p.product_type === feature.id)) : null,
    scene: feature ? scene : undefined,
    types: category.types.filter(t => t !== feature).map(t => ({ name: t.name, href: href + "/" + t.slug })),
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
