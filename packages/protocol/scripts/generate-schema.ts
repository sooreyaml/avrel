/**
 * Generates the canonical JSON Schema (Draft 2020-12) for the Avrel protocol
 * from the Zod schemas: `dist/schema.json` (AVR-007, FR-PRO-04).
 *
 * Run after `tsc` via `pnpm --filter @avrel/protocol build`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import * as z from "zod/mini";

import { AVREL_ACTION_TYPES, AvrelActionSchema } from "../dist/actions.js";
import { AVREL_PROTOCOL_VERSION } from "../dist/envelope.js";
import { AVREL_EVENT_TYPES, AvrelEventSchema } from "../dist/events.js";

const here = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(here, "../dist/schema.json");

const options = { target: "draft-2020-12" } as const;
const events = z.toJSONSchema(AvrelEventSchema, options);
const actions = z.toJSONSchema(AvrelActionSchema, options);

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://avrel.dev/schema/v1/schema.json",
  title: "Avrel Protocol v1",
  description:
    "Canonical Avrel protocol: server-to-client events (AvrelEvent) and client-to-server actions (AvrelAction).",
  "x-avrel-protocol-version": AVREL_PROTOCOL_VERSION,
  "x-avrel-event-types": [...AVREL_EVENT_TYPES],
  "x-avrel-action-types": [...AVREL_ACTION_TYPES],
  anyOf: [{ $ref: "#/$defs/AvrelEvent" }, { $ref: "#/$defs/AvrelAction" }],
  $defs: {
    AvrelEvent: stripSchemaHeader(events),
    AvrelAction: stripSchemaHeader(actions),
  },
};

function stripSchemaHeader(value: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _schema, ...rest } = value;
  return rest;
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `${JSON.stringify(schema, null, 2)}\n`);
console.log(`wrote ${outFile}`);
