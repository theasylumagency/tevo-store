import { siteUrl } from "@/lib/site";

// Flitt may return the browser with a form POST. The first-party receipt cookie
// grants access on the following GET. The return request never settles a sale.
function back(req: Request) {
  const number = new URL(req.url).searchParams.get("order") ?? "";
  const path = /^[A-Z]{1,8}-[0-9]{1,16}$/.test(number) ? "/order/" + number : "/";
  return Response.redirect(new URL(path, siteUrl()), 303);
}
export const GET = back;
export const POST = back;
