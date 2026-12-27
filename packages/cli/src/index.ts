#!/usr/bin/env node
import { AVREL_PROTOCOL_VERSION } from "@avrel/protocol";

/** Phase 0 placeholder CLI entry (commands land in Phase 5, AVR-039). */
export function main(argv: readonly string[]): number {
  if (argv.includes("--version")) {
    console.log(`avrel 0.0.0 (protocol v${AVREL_PROTOCOL_VERSION})`);
  } else {
    console.log("avrel: commands arrive in Phase 5 (init | add | list | diff)");
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
