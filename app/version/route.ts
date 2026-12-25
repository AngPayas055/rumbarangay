import build from "../../build-info.json";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(build, { headers: { "Cache-Control": "no-store" } });
}
