"use client";

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";

import { Button } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import type { CodeTheme, HighlightToken } from "./highlighter.js";

export interface CodeBlockProps {
  code: string;
  language?: string;
  /** True while the surrounding Markdown fence has not been closed. */
  isOpen?: boolean;
  codeTheme?: CodeTheme;
}

const cache = new Map<string, HighlightToken[][]>();
const CACHE_LIMIT = 100;

export const CodeBlock = memo(function CodeBlock({
  code,
  language = "",
  isOpen = false,
  codeTheme,
}: CodeBlockProps): ReactElement {
  const light = codeTheme?.light;
  const dark = codeTheme?.dark;
  const key = JSON.stringify([language, light ?? null, dark ?? null, code]);
  const [highlighted, setHighlighted] = useState<{
    key: string;
    lines: HighlightToken[][];
  } | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (isOpen || !language || /^(text|txt|plain|plaintext)$/i.test(language)) return;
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
  }, [code, language, isOpen, key, light, dark]);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(code);
      if (!mounted.current) return;
      setCopyState("copied");
    } catch {
      if (!mounted.current) return;
      setCopyState("error");
    }
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), 2000);
  };

  const lines = !isOpen && highlighted?.key === key ? highlighted.lines : null;
  const state =
    copyState !== "idle" ? copyState : isOpen ? "open" : lines ? "highlighted" : "plain";

  return (
    <div className="avrel-code-block" data-avrel-component="code-block" data-state={state}>
      <div className="avrel-code-block__header">
        <span className="avrel-code-block__language">{language || "text"}</span>
        <Button variant="ghost" size="sm" aria-label="Copy code" onClick={() => void copy()}>
          <Icon name={copyState === "copied" ? "check" : "copy"} />
          <span>
            {copyState === "copied" ? "Copied" : copyState === "error" ? "Copy failed" : "Copy"}
          </span>
        </Button>
        <span className="avrel-visually-hidden" role="status">
          {copyState === "copied"
            ? "Code copied"
            : copyState === "error"
              ? "Unable to copy code"
              : ""}
        </span>
      </div>
      {/* The code region is horizontally scrollable and must be reachable by keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <pre className="avrel-code-block__pre" tabIndex={0}>
        <code className={language ? `language-${language}` : undefined}>
          {lines
            ? lines.map((line, lineIndex) => (
                <span className="avrel-code-block__line" key={lineIndex}>
                  {line.map((token, index) => {
                    const style =
                      token.light || token.dark
                        ? ({
                            ...(token.light ? { "--avrel-code-light": token.light } : {}),
                            ...(token.dark ? { "--avrel-code-dark": token.dark } : {}),
                          } as CSSProperties)
                        : undefined;
                    return (
                      <span
                        key={index}
                        className="avrel-code-block__token"
                        data-syntax={token.kind}
                        data-custom={style ? "true" : undefined}
                        style={style}
                      >
                        {token.content}
                      </span>
                    );
                  })}
                  {lineIndex < lines.length - 1 ? "\n" : null}
                </span>
              ))
            : code}
        </code>
      </pre>
    </div>
  );
});
