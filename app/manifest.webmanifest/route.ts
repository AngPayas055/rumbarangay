import manifest from "../pwa.json";
import build from "../../build-info.json";

export function GET() {
  const name =
    build.environment === "beta" ? "Rumbarangay Beta" : manifest.name;
  return Response.json(
    { ...manifest, id: "/", name, short_name: name },
    {
      headers: {
        "Content-Type": "application/manifest+json",
        "Cache-Control": "no-store",
      },
    },
  );
}
