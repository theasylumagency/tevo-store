"use server";

import { revalidatePath, updateTag } from "next/cache";
import { currentStaff } from "@/lib/auth/admin";
import { CategoryConflictError, CategoryInputError, publishCategories } from "@/lib/catalog/category-editor";
import { getAvailableMedia } from "@/lib/media";

export async function saveCategoriesAction(input: unknown) {
  const actor = await currentStaff();
  if (actor?.role !== "admin") return { error: "ცვლილებების გამოსაქვეყნებლად შედი ადმინისტრატორის ანგარიშით." };
  try {
    const saved = await publishCategories(input, actor.label, await getAvailableMedia());
    updateTag("catalog");
    updateTag("homepage");
    revalidatePath("/admin/categories");
    return { saved };
  } catch (error) {
    if (error instanceof CategoryInputError) return { error: error.message, conflict: error instanceof CategoryConflictError };
    console.error("Category publication failed", error instanceof Error ? error.name : "unknown");
    return { error: "ცვლილებების შენახვა ვერ დადასტურდა. გადაამოწმე შედეგი და სცადე ხელახლა." };
  }
}
