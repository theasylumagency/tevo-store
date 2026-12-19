import { activeDirectory } from "@/lib/delivery/destinations";

const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const revision = query.get("revision") ?? "";
  if (query.size !== 1 || !/^[1-9]\d{0,9}$/.test(revision) || Number(revision) > 2147483647)
    return Response.json({error:"invalid_revision"},{status:400,headers});
  try {
    const data = await activeDirectory(Number(revision));
    return data ? Response.json(data,{headers}) : Response.json({error:"tariff_changed"},{status:409,headers});
  } catch {
    return Response.json({error:"unavailable"},{status:503,headers});
  }
}
