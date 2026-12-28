import type { Metadata } from "next";
import { Workspace } from "../../components/workspace";
import { readScenarioTraces } from "../../lib/fixtures-server";
import { resolveScenario } from "../../lib/scenarios";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Workspace",
  description:
    "Replay recorded agentic runs or connect live over SSE and WebSocket to test streaming, tool calls, plans, and human-in-the-loop approvals.",
  path: "/workspace",
});

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params["scenario"];
  const scenario = resolveScenario(typeof raw === "string" ? raw : null);
  return <Workspace key={scenario} traces={readScenarioTraces()} initialScenario={scenario} />;
}
