import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { cookies } from "next/headers";
import { makeSession, verifySession } from "./session";
import type { Identity } from "./staff";
export type { CatalogRole } from "./staff";
export const ADMIN_COOKIE = "admin_session";

export async function setStaffSession(person: Identity) {
  const session = makeSession(person.role, person);
  (await cookies()).set(ADMIN_COOKIE, session.value, { httpOnly: true, sameSite: "lax", path: "/",
    secure: process.env.NODE_ENV === "production", maxAge: session.maxAge });
}

export const currentStaff = cache(async () => {
  await connection();
  return verifySession((await cookies()).get(ADMIN_COOKIE)?.value);
});
export async function catalogRole() { return (await currentStaff())?.role ?? null; }

export async function requireCatalogRole() {
  const role = await catalogRole();
  if (!role) redirect("/admin/login?next=/admin/catalog");
  return role;
}

export async function requireAdmin() {
  const actor = await currentStaff();
  if (actor?.role !== "admin") throw new Error("unauthorized");
  return actor;
}

export async function isAdmin() {
  return (await catalogRole()) === "admin";
}
