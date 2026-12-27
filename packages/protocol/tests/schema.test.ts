import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AVREL_ACTION_TYPES, AVREL_EVENT_TYPES } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));

interface JsonSchema {
  $schema?: string;
  oneOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  const?: unknown;
  $defs?: Record<string, JsonSchema>;
}

describe("generated dist/schema.json", () => {
  const schema = JSON.parse(
    readFileSync(resolve(here, "../dist/schema.json"), "utf8"),
  ) as JsonSchema & { $defs: Record<string, JsonSchema> };

  const discriminators = (union: JsonSchema | undefined) =>
    (union?.oneOf ?? []).map((variant) => variant.properties?.type?.const);

  it("is JSON Schema Draft 2020-12", () => {
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
  });

  it("covers all 15 events and 6 actions", () => {
    expect(discriminators(schema.$defs.AvrelEvent)).toEqual([...AVREL_EVENT_TYPES]);
    expect(discriminators(schema.$defs.AvrelAction)).toEqual([...AVREL_ACTION_TYPES]);
  });
});
