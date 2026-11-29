"use server";

import { requireAdmin } from "@/lib/auth/admin";
import { refreshPairing, startPairing } from "@/lib/khidi/pairing";

export async function connectKhidiAction(form: FormData) {
  const actor = await requireAdmin();
  const code = form.get("code");
  return startPairing(typeof code === "string" && code.length <= 80 ? code : "", actor.label);
}

export async function checkKhidiAction() {
  await requireAdmin();
  return refreshPairing();
}
