import "server-only";
import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { categoryPreferences, storeCatalogs } from "@/db/schema";
import { categoryConflict, currentPreferences, localCategories, type CategoryPreferences } from "./category-preferences";
import { latestCategoryRevision } from "./published";
import { forStore } from "./lock";
import type { Catalog } from "./types";

const key = z.string().min(1).max(96).regex(/^[A-Z0-9_]+$/);
const input = z.strictObject({
  version: z.string().length(64),
  revision: z.number().int().nonnegative(),
  document: z.strictObject({
    order: z.array(key).max(2000),
    edits: z.array(z.strictObject({
      id: key,
      name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u).optional(),
      parent_id: key.nullable().optional(),
      nav_hidden: z.literal(true).optional(),
      photo: z.string().max(255).optional(),
    })).max(2000),
  }),
});

export class CategoryInputError extends Error {}
export class CategoryConflictError extends CategoryInputError {}

// Changes in order, names and nesting matter to this editor. Frequent stock or price updates do not.
function signature(catalog: Catalog) {
  const structure = catalog.categories.map(c => [c.id, c.name, c.position, c.parent_id]);
  return createHash("sha256").update(JSON.stringify(structure)).digest("hex");
}

/** Limit selection to this store's uploaded photos and media on currently visible products. */
export function categoryPhotos(catalog: Catalog, available: string[]) {
  const files = new Set(available.filter(file =>
    /^(?:originals|homepage|reviewed|canonical)\/[^/\\?#%\p{Cc}]+\.(?:webp|avif|jpg|jpeg|png)$/iu.test(file)));
  const photos = new Map<string, { file: string; label: string; category?: string }>();
  for (const file of files) if (file.startsWith("homepage/")) {
    photos.set(file, { file, label: "ატვირთული ფოტო · " + file.slice(9, 17) });
  }
  for (const product of catalog.products) if (product.visible) {
    for (const { file, position } of product.media) if (files.has(file)) {
      photos.set(file, { file, label: product.name + " · " + position, category: product.category });
    }
  }
  return photos;
}

export async function readCategoryEditor(available: string[]) {
  const db = await getDb();
  const menu = latestCategoryRevision(db, getStore().id);
  const [row] = await db.select({
    catalog: storeCatalogs.published, revision: menu.revision, saved: menu.document,
  }).from(storeCatalogs).leftJoin(menu, eq(menu.storeId, storeCatalogs.storeId)).where(forStore());
  if (!row) throw new Error("Store catalog has not been initialized");
  const { catalog } = row;
  const photos = categoryPhotos(catalog, available);
  const preferences = currentPreferences(catalog, row.saved);
  const counts = new Map<string, number>();
  for (const p of catalog.products) if (p.visible) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return {
    categories: catalog.categories.map(c => ({ ...c, count: counts.get(c.id) ?? 0 })),
    photos: [...photos.values()], revision: row.revision ?? 0, version: signature(catalog),
    document: { ...preferences, edits: preferences.edits.map(e => {
      if (!e.photo || photos.has(e.photo)) return e;
      const edit = { ...e };
      delete edit.photo;
      return edit;
    }) },
  };
}

export async function publishCategories(value: unknown, actor: string, available: string[]) {
  const parsed = input.safeParse(value);
  if (!parsed.success) throw new CategoryInputError("შეამოწმე კატეგორიების სახელები და პარამეტრები.");
  const { version, revision, document } = parsed.data;
  const { order, edits } = document;
  const db = await getDb(), storeId = getStore().id;
  return db.transaction(async tx => {
    // Serialize even the first publication and guard the source while verifying edits.
    const [row] = await tx.select({ catalog: storeCatalogs.published }).from(storeCatalogs).where(forStore()).for("update");
    const [last] = await tx.select({ revision: categoryPreferences.revision }).from(categoryPreferences)
      .where(eq(categoryPreferences.storeId, storeId)).orderBy(desc(categoryPreferences.revision)).limit(1);
    if (!row || version !== signature(row.catalog) || revision !== (last?.revision ?? 0)) {
      throw new CategoryConflictError("კატეგორიები უკვე შეიცვალა. გახსენი განახლებული ვერსია და გადაამოწმე ცვლილებები.");
    }
    const categories = row.catalog.categories;
    const ids = new Set(categories.map(c => c.id));
    if (new Set(order).size !== order.length || order.some(id => !ids.has(id)) ||
        new Set(edits.map(e => e.id)).size !== edits.length ||
        edits.some(e => !ids.has(e.id) || (e.parent_id && !ids.has(e.parent_id)))) {
      throw new CategoryInputError("აირჩიე მხოლოდ ამ კატალოგში არსებული კატეგორიები. კატეგორია არ უნდა მეორდებოდეს.");
    }
    const conflict = categoryConflict(categories, edits);
    if (conflict) throw new CategoryInputError(conflict.message);
    const photos = categoryPhotos(row.catalog, available);
    if (edits.some(e => e.photo !== undefined && !photos.has(e.photo))) {
      throw new CategoryInputError("ერთ-ერთი ფოტო აღარ არის ხელმისაწვდომი. აირჩიე სხვა ფოტო.");
    }
    const names = new Set<string>();
    for (const c of localCategories(categories, document)) {
      const label = JSON.stringify([c.parent_id ?? null, c.name.normalize().trim().toLowerCase()]);
      if (names.has(label)) throw new CategoryInputError("ამ ჯგუფში სახელი „" + c.name + "“ მეორდება. აირჩიე სხვა სახელი.");
      names.add(label);
    }
    const saved: CategoryPreferences = { order, edits: edits.filter(edit => Object.keys(edit).length > 1) };
    await tx.insert(categoryPreferences).values({ storeId, revision: revision + 1, document: saved, actor });
    return { revision: revision + 1, document: saved };
  });
}
