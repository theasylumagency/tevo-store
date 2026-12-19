import type { Category } from "./types";

/** Includes the category itself. Visibility in a menu never changes membership. */
export function categoryIdsInTree(categories: readonly Pick<Category, "id" | "parent_id">[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const c of categories) {
    if (!c.parent_id) continue;
    const ids = children.get(c.parent_id) ?? [];
    ids.push(c.id);
    children.set(c.parent_id, ids);
  }
  const ids = new Set([id]);
  // Set iteration also visits newly added children, once per ID even in a malformed tree.
  for (const current of ids) {
    for (const child of children.get(current) ?? []) ids.add(child);
  }
  return ids;
}
