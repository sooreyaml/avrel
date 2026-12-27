import axe from "axe-core";
import { expect, vi } from "vitest";

export async function expectAccessible(container: Element = document.body): Promise<void> {
  const result = await axe.run(container, {
    // jsdom cannot communicate with sandboxed iframe documents; the iframe element is still checked.
    iframes: false,
    rules: {
      // jsdom does not calculate layout or rendered colors; contrast is checked separately.
      "color-contrast": { enabled: false },
    },
  });
  const violations = result.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.html).join(" | ")})`,
  );
  expect(violations).toEqual([]);
}

export function mockMedia(initial: { dark?: boolean; mobile?: boolean } = {}) {
  const state = { dark: initial.dark ?? false, mobile: initial.mobile ?? false };
  const listeners = new Map<string, Set<() => void>>();
  const matches = (query: string) => {
    if (query.includes("prefers-color-scheme: dark")) return state.dark;
    if (query.includes("max-width: 767px")) return state.mobile;
    return false;
  };
  const matchMedia = vi.fn((query: string) => {
    if (!listeners.has(query)) listeners.set(query, new Set());
    const set = listeners.get(query)!;
    return {
      get matches() {
        return matches(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) => set.add(listener),
      removeEventListener: (_: string, listener: () => void) => set.delete(listener),
      addListener: (listener: () => void) => set.add(listener),
      removeListener: (listener: () => void) => set.delete(listener),
      dispatchEvent: () => true,
    };
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: matchMedia,
  });
  return {
    set(next: { dark?: boolean; mobile?: boolean }) {
      Object.assign(state, next);
      for (const set of listeners.values()) for (const listener of [...set]) listener();
    },
    listenerCount() {
      let count = 0;
      for (const set of listeners.values()) count += set.size;
      return count;
    },
  };
}

export function percentile95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] ?? 0;
}
