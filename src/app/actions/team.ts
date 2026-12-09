"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, setStaffSession } from "@/lib/auth/admin";
import { deliveryPreferences, acceptInvite, firstAdmin, inviteStaff, manageStaff, StaffError } from "@/lib/auth/staff";

type Result = { error?: string; token?: string; done?: boolean };
const field = (f: FormData, key: string) => String(f.get(key) ?? "");
function failure(error: unknown) {
  if (error instanceof StaffError) return { error: error.message };
  throw error;
}
export async function teamAction(_: Result, f: FormData): Promise<Result> {
  const actor = await requireAdmin();
  let token: string | undefined;
  try {
    const action = field(f, "action");
    if (action === "bootstrap") {
      const first = await firstAdmin(actor, field(f, "name"), field(f, "email"), field(f, "password"));
      await setStaffSession(first);
    } else if (action === "delivery") {
      await deliveryPreferences(actor,field(f,"id"),field(f,"deliveryEmail"),field(f,"deliveryMode"),f.get("owner")==="on");
    } else if (action === "create") {
      token = await inviteStaff(actor, field(f, "name"), field(f, "email"), field(f, "role"));
    } else {
      token = await manageStaff(actor, field(f, "id"), Number(field(f, "version")), action);
    }
  } catch (error) { return failure(error); }
  revalidatePath("/admin", "layout");
  return { done: true, token };
}
export async function joinAction(_: Result, f: FormData): Promise<Result> {
  try {
    const person = await acceptInvite(field(f, "token"), field(f, "password"));
    await setStaffSession(person);
  } catch (error) { return failure(error); }
  redirect("/admin");
}
