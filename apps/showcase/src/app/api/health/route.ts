import { AVREL_PROTOCOL_VERSION } from "@avrel/protocol";
import { NextResponse } from "next/server";
import { getAvrelRelease, getAvrelRevision } from "../../../lib/release";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "avrel-showcase",
      protocol_version: AVREL_PROTOCOL_VERSION,
      release: getAvrelRelease(),
      revision: getAvrelRevision(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
