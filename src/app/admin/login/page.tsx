import { Suspense } from "react";
import type { Metadata } from "next";
import { hasStaff } from "@/lib/auth/staff";
import { connection } from "next/server";
import { LoginForm } from "./LoginForm";
import { AdminMasthead } from "@/components/admin/AdminMasthead";

export const metadata: Metadata = { title: "შესვლა", robots: { index: false, follow: false } };

async function WithNext({ searchParams }: PageProps<"/admin/login">) {
  const sp = await searchParams;
  const next = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  await connection();
  return <LoginForm named={await hasStaff()} next={next && next.startsWith("/admin") ? next : "/admin"} />;
}

export default function LoginPage(props: PageProps<"/admin/login">) {
  return <main id="admin-content" className="admin-gate" tabIndex={-1}><AdminMasthead/><Suspense fallback={null}><WithNext {...props} /></Suspense></main>;
}
