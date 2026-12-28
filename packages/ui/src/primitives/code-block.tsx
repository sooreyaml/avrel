"use client";

import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";

import { useHighlight } from "../lib/use-highlight.js";
import { Button } from "./controls.js";
import { Icon } from "./icons.js";
import type { CodeTheme, HighlightToken } from "../lib/highlighter.js";

export interface CodeBlockProps {
  code: string;
  language?: string;
  /** True while the surrounding Markdown fence has not been closed. */
  isOpen?: boolean;
  codeTheme?: CodeTheme;
  filename?: string;
  /** Header label shown instead of the language name. */
  title?: string;
  showLineNumbers?: boolean;
  /** Use the smaller radius for code nested inside a card or pane. */
  nested?: boolean;
  /** Replaces the header label, for example with package-manager tabs. */
  headerContent?: ReactNode;
}

export const CodeBlock = memo(function CodeBlock({
  code,
  language = "",
  isOpen = false,
  codeTheme,
  filename,
  title,
  showLineNumbers = true,
  nested = false,
  headerContent,
}: CodeBlockProps): ReactElement {
  const lines = useHighlight(code, language, isOpen, codeTheme);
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

  const rendered = useMemo<HighlightToken[][]>(() => {
    const source = code.split("\n");
    return source.map((text, index) => {
      const line = lines?.[index];
      if (line && line.map((token) => token.content).join("") === text) return line;
      return text ? [{ content: text }] : [];
    });
  }, [code, lines]);

  const state =
    copyState !== "idle" ? copyState : isOpen ? "open" : lines ? "highlighted" : "plain";
  const label = title || filename || language || "text";

  return (
    <div
      className="avrel-code-block"
      data-avrel-component="code-block"
      data-state={state}
      data-nested={nested ? "true" : undefined}
      data-line-numbers={showLineNumbers ? "true" : "false"}
    >
      <div className="avrel-code-block__header">
        {headerContent ?? (
          <span className="avrel-code-block__language" title={label}>
            <Icon name={filename ? "file" : "code"} size={14} />
            <span className="avrel-code-block__label">{label}</span>
          </span>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="avrel-code-block__copy"
          aria-label="Copy code"
          data-copied={copyState === "copied" ? "true" : undefined}
          onClick={() => void copy()}
        >
          <Icon name={copyState === "copied" ? "check" : "copy"} size={14} />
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
      {/* eslint-disable jsx-a11y/no-noninteractive-tabindex */}
      <pre
        className="avrel-code-block__pre"
        tabIndex={0}
        style={{ "--avrel-code-digits": String(rendered.length).length } as CSSProperties}
      >
        <code className={language ? `language-${language}` : undefined}>
          {rendered.map((line, lineIndex) => (
            <span className="avrel-code-block__line" key={lineIndex}>
              <span className="avrel-code-block__text">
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
              </span>
              {lineIndex < rendered.length - 1 ? (
                <span className="avrel-code-block__break">{"\n"}</span>
              ) : null}
            </span>
          ))}
        </code>
      </pre>
      {/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
    </div>
  );
});

/** Inline highlighted code for compact command surfaces. */
export function HighlightedCode({
  code,
  language,
}: {
  code: string;
  language: string;
}): ReactElement {
  const lines = useHighlight(code, language);
  if (!lines) return <>{code}</>;
  const rendered = lines.map((line) => line.map((token) => token.content).join("")).join("\n");
  if (rendered !== code) return <>{code}</>;
  return (
    <>
      {lines.map((line, lineIndex) => (
        <Fragment key={lineIndex}>
          {line.map((token, index) => (
            <span key={index} className="avrel-code-block__token" data-syntax={token.kind}>
              {token.content}
            </span>
          ))}
          {lineIndex < lines.length - 1 ? "\n" : null}
        </Fragment>
      ))}
    </>
  );
}
