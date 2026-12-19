import type { Catalog, Category } from "./types";

/** Absence inherits the current upstream value. An explicit null means top level. */
export interface CategoryEdit {
  id: string;
  name?: string;
  parent_id?: string | null;
  nav_hidden?: boolean;
  photo?: string;
}

export interface CategoryPreferences {
  order: string[];
  edits: CategoryEdit[];
}

export const inheritedCategories: CategoryPreferences = { order: [], edits: [] };

/** A change to a parent also changes the depth of every descendant. */
export function categoryConflict(categories: Category[], edits: CategoryEdit[]) {
  const parents = new Map(categories.map(c => [c.id, c.parent_id]));
  for (const edit of edits) if (edit.parent_id !== undefined) parents.set(edit.id, edit.parent_id);
  for (const key of parents.keys()) {
    const path = new Set<string>();
    let id: string | null | undefined = key;
    while (id) {
      if (path.has(id)) return { path, message: "კატეგორია საკუთარ ქვეკატეგორიაში ვერ გადავა." };
      path.add(id);
      if (path.size > 5) return { path, message: "მენიუში მაქსიმუმ 5 დონე შეიძლება იყოს." };
      id = parents.get(id);
    }
  }
}

/** Reconcile after imports without mutating the saved revision or resurrecting removed categories. */
export function currentPreferences(catalog: Catalog, saved?: CategoryPreferences | null): CategoryPreferences {
  if (!saved) return inheritedCategories;
  const ids = new Set(catalog.categories.map(c => c.id));
  const files = new Set(catalog.products.filter(p => p.visible).flatMap(p => p.media.map(m => m.file)));
  const edits = saved.edits.filter(edit => ids.has(edit.id)).map(edit => {
    const next = { ...edit };
    if (next.parent_id && !ids.has(next.parent_id)) delete next.parent_id;
    if (next.photo && !next.photo.startsWith("homepage/") && !files.has(next.photo)) delete next.photo;
    return next;
  });
  // The inherited tree is validated on import. A subsequent reparent can still conflict
  // with a local edge. Drop only those local edges, preserving independent overrides.
  for (;;) {
    const conflict = categoryConflict(catalog.categories, edits);
    if (!conflict) break;
    const conflicts = edits.filter(e => conflict.path.has(e.id) && e.parent_id !== undefined);
    if (!conflicts.length) break;
    for (const edit of conflicts) delete edit.parent_id;
  }
  return { order: saved.order.filter(id => ids.has(id)), edits: edits.filter(edit => Object.keys(edit).length > 1) };
}

export function localCategories(categories: Category[], preferences: CategoryPreferences): Category[] {
  const edits = new Map(preferences.edits.map(edit => [edit.id, edit]));
  const result = categories.map(c => ({ ...c, ...edits.get(c.id) }));
  if (!preferences.order.length) return result;
  const rank = new Map(preferences.order.map((id, index) => [id, index]));
  // New categories follow the existing menu in upstream order.
  const last = preferences.order.length;
  result.sort((a, b) => (rank.get(a.id) ?? last) - (rank.get(b.id) ?? last));
  return result.map((category, i) => ({ ...category, position: i + 1 }));
}

export function applyCategoryPreferences(catalog: Catalog, saved?: CategoryPreferences | null): Catalog {
  if (!saved || (!saved.order.length && !saved.edits.length)) return catalog;
  return { ...catalog, categories: localCategories(catalog.categories, currentPreferences(catalog, saved)) };
}
