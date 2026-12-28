"use client";

import { useEffect, useState } from "react";
import type { CodeTheme, HighlightToken } from "./highlighter.js";

const cache = new Map<string, HighlightToken[][]>();
const CACHE_LIMIT = 100;

export function useHighlight(
  code: string,
  language: string,
  disabled = false,
  codeTheme?: CodeTheme,
): HighlightToken[][] | null {
  const light = codeTheme?.light;
  const dark = codeTheme?.dark;
  const key = JSON.stringify([language, light ?? null, dark ?? null, code]);
  const [highlighted, setHighlighted] = useState<{
    key: string;
    lines: HighlightToken[][];
  } | null>(null);

  useEffect(() => {
    if (disabled || !language || /^(text|txt|plain|plaintext)$/i.test(language)) return;
    let cancelled = false;
    const cached = cache.get(key);
    const load = cached
      ? Promise.resolve(cached)
      : import("./highlighter.js").then((module) =>
          module.highlightCode(
            code,
            language,
            light !== undefined && dark !== undefined ? { light, dark } : undefined,
          ),
        );
    void load
      .then((lines) => {
        if (!lines) return;
        if (!cache.has(key)) {
          if (cache.size >= CACHE_LIMIT) {
            const first = cache.keys().next().value;
            if (first !== undefined) cache.delete(first);
          }
          cache.set(key, lines);
        }
        if (!cancelled) setHighlighted({ key, lines });
      })
      .catch(() => {
        // Keep the plain-text fallback if the grammar or theme cannot be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, [code, language, disabled, key, light, dark]);

  return !disabled && highlighted?.key === key ? highlighted.lines : null;
}
