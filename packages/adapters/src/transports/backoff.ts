export interface BackoffOptions {
  /** First retry ceiling in ms (default 500). */
  baseMs?: number;
  /** Maximum retry ceiling in ms (default 15,000). */
  maxMs?: number;
  /** Injectable RNG for deterministic tests (default `Math.random`). */
  random?: () => number;
}

/**
 * Exponential backoff with full jitter (FR-ADP-03):
 * ceiling = min(maxMs, baseMs * 2^attempt); delay = random() * ceiling.
 * attempt is 0-based, giving ceilings 500, 1000, 2000, 4000, 8000, 15000, 15000...
 */
export function backoffDelay(attempt: number, options: BackoffOptions = {}): number {
  const base = options.baseMs ?? 500;
  const max = options.maxMs ?? 15_000;
  const random = options.random ?? Math.random;
  const ceiling = Math.min(max, base * 2 ** Math.max(0, attempt));
  return Math.floor(random() * ceiling);
}

/** The un-jittered ceiling for an attempt (useful for assertions and UI countdowns). */
export function backoffCeiling(attempt: number, options: BackoffOptions = {}): number {
  const base = options.baseMs ?? 500;
  const max = options.maxMs ?? 15_000;
  return Math.min(max, base * 2 ** Math.max(0, attempt));
}
