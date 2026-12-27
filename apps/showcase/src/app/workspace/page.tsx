import type { Metadata } from "next";
import { Workspace } from "../../components/workspace";
import { readScenarioTraces } from "../../lib/fixtures-server";
import { resolveScenario } from "../../lib/scenarios";

export const metadata: Metadata = { title: "Workspace" };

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
