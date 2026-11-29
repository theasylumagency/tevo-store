"use server";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { changePick, PickError } from "@/lib/badges/service";
import { validDay } from "@/lib/badges/model";

export async function dailyPickAction(form: FormData) {
  const actor = await requireAdmin(), read = (k: string) => String(form.get(k) ?? "");
  const day = read("day"), query = new URLSearchParams(validDay(day) ? { day } : {});
  try {
    const intent = read("intent");
    if (intent !== "remove" && intent !== "save") throw new PickError("აირჩიე მოქმედება.");
    await changePick(day, read("revision"), intent === "remove" ? null : { productId: read("product"), reason: read("reason") }, actor.label);
    updateTag("product-badges");
    revalidatePath("/admin/badges");
    query.set("done", intent);
  } catch (error) {
    if (!(error instanceof PickError)) throw error;
    query.set("error", error.message);
  }
  redirect("/admin/badges?" + query);
}
