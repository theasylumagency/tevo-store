"use server";
import { updateTag, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { changeSale } from "@/lib/catalog/sales";
import { catalogProductIdPattern } from "@/lib/catalog/types";
import { CatalogInputError } from "@/lib/catalog/publication";

export async function saleAction(form: FormData) {
  const actor = await requireAdmin();
  const field = (key: string) => String(form.get(key) ?? "");
  const id = field("productId"), intent = field("intent");
  if (!catalogProductIdPattern.test(id) || (intent !== "start" && intent !== "stop")) throw new Error("Invalid sale action");
  const path = "/admin/catalog/" + id;
  try {
    await changeSale(id, field("version"), intent === "start" ? { kind: "start", amount: field("amount"), start: field("start"), end: field("end") }
      : { kind: "stop", saleId: Number(field("saleId")) }, actor.label);
  } catch (e) {
    if (e instanceof CatalogInputError) redirect(path + "?error=" + encodeURIComponent(e.message) + "#sale");
    throw e;
  }
  updateTag("catalog");
  revalidatePath("/admin/pricing");
  revalidatePath(path);
  redirect(path + "?sale=" + intent + "#sale");
}
