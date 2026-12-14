"use server";

import { updateTag } from "next/cache";
import { syncPairedCatalog } from "@/lib/khidi/agrotrade";
import { requireAdmin } from "@/lib/auth/admin";
import { refreshPairing, startPairing } from "@/lib/khidi/pairing";

export async function connectKhidiAction(form: FormData) {
  const actor = await requireAdmin();
  const code = form.get("code");
  const result = await startPairing(typeof code === "string" && code.length <= 80 ? code : "", actor.label);
  return syncPairedCatalog(result, () => updateTag("catalog"));
}

export async function checkKhidiAction() {
  await requireAdmin();
  return syncPairedCatalog(await refreshPairing(), () => updateTag("catalog"));
}
