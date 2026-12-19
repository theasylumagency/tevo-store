/**
 * Catalog data contract v1 (mirrors data/catalog.schema.json).
 * Today a file produces it; later the Khidi API returns exactly this shape.
 */

export const catalogProductIdPattern = /^(?:at-\d+|p-[a-f0-9]{32})$/;

export type RelationType = "spare_part" | "accessory" | "consumable" | "fits" | "variant" | "same_size";

export interface Spec {
  key: string;
  label: string;
  value: string;
  num?: number;
  num_max?: number;
  unit?: string;
  source?: string;
}

export interface MediaItem {
  asset_key?: string;
  file: string;
  source_url?: string;
  width?: number;
  height?: number;
  quality?: "ok" | "review";
  quality_flags?: string[];
  role: "main" | "gallery";
  position: number;
  status?: string;
}

export interface Relation {
  type: RelationType;
  product_id: string;
  reason?: string;
}

export type EditorialLinkKind = "compare" | "alternative" | "attachment" | "part" | "kit" | "supply" | "fits";
export interface EditorialLink { kind: EditorialLinkKind; product_id: string }

export interface Compatibility {
  product_types?: string[];
  brands?: string[] | null;
  tire_size?: string;
  engine_model?: string;
  note?: string;
}

export interface Product {
  id: string;
  slug: string;
  legacy_wp_id: number | null;
  name: string;
  subtitle: string | null;
  name_legacy: string | null;
  product_type: string;
  category: string;
  brand: string | null;
  model: string | null;
  variant_group: string | null;
  price: { currency: "GEL"; base: number | null; promo: number | null; lowest30?: number };
  availability: { status: "in_stock" | "low_stock" | "out_of_stock" | "confirm_with_store"; source?: string; available_to_sell?: number | null };
  visible: boolean;
  attributes: Record<string, string | boolean>;
  specs: Spec[];
  features: string[];
  kit?: string[];
  editorial_links?: EditorialLink[];
  photo_selection_pending?: boolean;
  /** Upstream delivery plan; resolved before public publication. */
  reviewed_gallery?: MediaItem[];
  /** Canonical delivery plan; digest-addressed, already published Hub derivatives. */
  canonical_gallery?: MediaItem[];
  canonical_active?: boolean;
  catalog_origin?: "canonical";
  description: string;
  reviewed_fitment?: {kind: "model" | "part"; engine: string | null; tire: string | null; axle: string | null};
  compatibility: Compatibility | null;
  relations: Relation[];
  media: MediaItem[];
  videos: string[];
  codes: { ean?: string; supplier?: string; legacy_internal?: string };
  data_quality: { score: number; issues: string[] };
}

export interface Category {
  /** Stable upstream key for the parent. Store overrides only affect navigation. */
  parent_id?: string | null;
  nav_hidden?: boolean;
  photo?: string;
  id: string;
  name: string;
  position: number;
  product_types: string[];
}

export interface ProductType {
  id: string;
  name: string;
  name_plural: string;
  category: string;
  facets: string[];
}

export interface Brand {
  id: string;
  name: string;
  name_ka?: string;
  slug?: string;
}

export interface AttributeDef {
  label: string;
  type: "enum" | "bool" | "text";
  values?: string[];
}

export interface SpecDef {
  key: string;
  label: string;
  unit: string | null;
  group: string;
}

export interface Catalog {
  schema_version: string;
  generated_at: string;
  source: { kind: string; [k: string]: unknown };
  categories: Category[];
  product_types: ProductType[];
  brands: Brand[];
  attribute_vocabulary: Record<string, AttributeDef>;
  spec_vocabulary: SpecDef[];
  quality_issue_labels: Record<string, string>;
  products: Product[];
}

export function isShowcaseCatalog(catalog: Pick<Catalog, "source">) {
  return catalog.source.kind === "khidi_api" && catalog.source.mode === "showcase";
}

export function hasStaffReservations(catalog: Pick<Catalog, "source">) {
  return isShowcaseCatalog(catalog) && catalog.source.orders === "staff_reservation";
}


export function canonicalActivationIds(catalog: Pick<Catalog,"source">): string[] {
  const ids = catalog.source.canonical_activated_ids;
  return Array.isArray(ids) ? ids.filter((id):id is string=>typeof id==="string") : [];
}
