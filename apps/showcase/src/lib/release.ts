export const AVREL_DEFAULT_RELEASE = "v2.1";

export function getAvrelRelease(): string {
  const tag = process.env["AVREL_RELEASE_TAG"]?.trim();
  return tag || AVREL_DEFAULT_RELEASE;
}

export function getAvrelRevision(): string {
  const rev = process.env["AVREL_REVISION"]?.trim() || process.env["SOURCE_COMMIT"]?.trim() || "";
  return rev || "unknown";
}
