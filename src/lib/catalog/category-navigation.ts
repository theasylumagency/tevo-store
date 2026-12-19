import type { Catalog, Category } from "./types";

const slug = (id: string) => id.toLowerCase().replaceAll("_", "-");

type Branch = Pick<Category, "id" | "parent_id" | "nav_hidden">;

/** A hidden parent must not make a separately visible child unreachable. */
export function menuRoots<T extends Branch>(categories: readonly T[]): T[] {
  const visible = categories.filter(c => !c.nav_hidden);
  const ids = new Set(visible.map(c => c.id));
  return visible.filter(c => !c.parent_id || !ids.has(c.parent_id));
}

/** Build links from the top level down. Slugs never depend on a display label. */
export function categoryAncestors(categories: ReadonlyMap<string, Category>, category: Category) {
  const links: { href: string; label: string }[] = [];
  const seen = new Set([category.id]);
  let id = category.parent_id;
  while (id && !seen.has(id)) {
    const parent = categories.get(id);
    if (!parent || parent.nav_hidden) break;
    seen.add(id);
    links.unshift({ href: "/catalog/" + slug(id), label: parent.name });
    id = parent.parent_id;
  }
  return links;
}

/** A type may now span sibling categories. Count a product once per ancestor, not once per type. */
export function categoryNavigation(catalog: Catalog, includeHidden = false, media?: ReadonlySet<string>) {
  const categories = new Map(catalog.categories.map(c => [c.id, c]));
  const typeNames = new Map(catalog.product_types.map(t => [t.id, t.name_plural]));
  const counts = new Map<string, Map<string, number>>();
  for (const product of catalog.products) {
    if (!product.visible) continue;
    const visited = new Set<string>();
    let id: string | null | undefined = product.category;
    while (id && !visited.has(id)) {
      visited.add(id);
      const inCategory = counts.get(id) ?? new Map<string, number>();
      inCategory.set(product.product_type, (inCategory.get(product.product_type) ?? 0) + 1);
      counts.set(id, inCategory);
      id = categories.get(id)?.parent_id;
    }
  }

  return catalog.categories.flatMap(c => {
    const byType = counts.get(c.id);
    if (!byType || (!includeHidden && c.nav_hidden)) return [];
    const category = { ...c };
    if (category.photo && !media?.has(category.photo)) delete category.photo;
    const ordered = new Set([...category.product_types, ...byType.keys()]);
    const types = [...ordered].flatMap(id => {
      const count = byType.get(id);
      return count ? [{ id, slug: slug(id), name: typeNames.get(id) ?? id, count }] : [];
    });
    return [{ ...category, slug: slug(c.id), count: types.reduce((sum, t) => sum + t.count, 0), types }];
  });
}
