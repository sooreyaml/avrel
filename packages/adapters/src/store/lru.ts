/**
 * Bounded insertion-ordered set used for per-run `seenEventIds` (FR-ADP-01, default cap 2,000).
 * Immutable: `add` returns a new instance when the value was not present.
 */
export class LruSet {
  readonly #items: ReadonlySet<string>;
  readonly capacity: number;

  constructor(capacity = 2000, items: Iterable<string> = []) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError("LruSet capacity must be a positive integer");
    }
    this.capacity = capacity;
    this.#items = new Set(items);
  }

  get size(): number {
    return this.#items.size;
  }

  has(value: string): boolean {
    return this.#items.has(value);
  }

  /** Returns a new set containing `value`, evicting the oldest entry when over capacity. */
  add(value: string): LruSet {
    if (this.#items.has(value)) return this;
    const next = new Set(this.#items);
    next.add(value);
    while (next.size > this.capacity) {
      const oldest = next.values().next();
      if (oldest.done) break;
      next.delete(oldest.value);
    }
    return new LruSet(this.capacity, next);
  }

  values(): string[] {
    return [...this.#items];
  }
}
