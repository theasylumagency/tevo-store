import { NextResponse, type NextRequest } from "next/server";
import { getStorefrontPresentation, RODO_CATALOG_HREF } from "@/config/presentation";
import { isKnownPath, knownRoutes } from "@/lib/catalog/routes";
import { getDecisionTask } from "@/lib/decisions/tasks";

/**
 * 1. /admin: optimistic gate (no cookie → login page). Real verification happens in requireAdmin().
 * 2. /p, /catalog, /info: unknown slugs get a real HTTP 404 (rewritten to a path no route matches,
 *    so Next renders app/not-found.tsx with status 404) instead of a streamed "not found" with 200.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/search") {
    if (getStorefrontPresentation() === "rodo" && !request.nextUrl.searchParams.get("q")?.trim()) {
      return NextResponse.redirect(new URL(RODO_CATALOG_HREF, request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login" || pathname === "/admin/join" || request.cookies.get("admin_session")?.value) return NextResponse.next();
    const url = new URL("/admin/login", request.url);
    let next = pathname;
    if (pathname === "/admin" || pathname === "/admin/orders") {
      const filters = new URLSearchParams();
      for (const key of ["status", "q"]) {
        const value = request.nextUrl.searchParams.get(key);
        if (value) filters.set(key, value);
      }
      if (filters.size) next = "/admin/orders?" + filters;
    }
    url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }

  if (pathname === "/choose" || pathname.startsWith("/choose/")) {
    if (pathname === "/choose/plot" && getStorefrontPresentation() === "agrotrade") return NextResponse.next();
    const parts = pathname.split("/").filter(Boolean);
    if (parts.length === 1 || (parts.length === 2 && getDecisionTask(parts[1]))) return NextResponse.next();
    return NextResponse.rewrite(new URL("/_not-found-route", request.url));
  }

  try {
    if (!isKnownPath(pathname, await knownRoutes())) {
      return NextResponse.rewrite(new URL("/_not-found-route", request.url));
    }
  } catch (e) {
    console.error("proxy: catalog unavailable, letting the page decide", e);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/search", "/admin/:path*", "/p/:path*", "/catalog/:path*", "/info/:path*", "/choose/:path*"] };
