import { AVREL_PROTOCOL_VERSION } from "@avrel/protocol";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(
    {
      status: "ok",
      service: "avrel-showcase",
      protocol_version: AVREL_PROTOCOL_VERSION,
      release: process.env["AVREL_RELEASE_TAG"] || "dev",
      revision: process.env["AVREL_REVISION"] || process.env["SOURCE_COMMIT"] || "unknown",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
