import { readFileSync } from "node:fs";
import path from "node:path";
import { SCENARIOS, SCENARIO_IDS, type ScenarioTrace } from "./scenarios";

function fixtureDirectory(): string {
  // Next.js runs with the app directory as its working directory.
  return path.resolve(process.cwd(), "../../fixtures");
}

export function readFixture(file: string): string {
  return readFileSync(path.join(/* turbopackIgnore: true */ fixtureDirectory(), file), "utf8");
}

export function readScenarioTraces(): ScenarioTrace[] {
  return SCENARIO_IDS.map((id) => ({ id, jsonl: readFixture(SCENARIOS[id].file) }));
}
