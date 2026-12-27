/** Phase 0 placeholder: registry generation is implemented in Phase 5 (AVR-037). */
export function buildRegistry(): readonly string[] {
  return [];
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  console.log(`registry-builder placeholder: ${buildRegistry().length} items`);
}
