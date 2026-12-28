"use client";

import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from "react";

import { languageFromFilename } from "../../lib/code-language.js";
import type { HighlightToken } from "../../lib/highlighter.js";
import { CopyButton } from "../../primitives/surface.js";
import { Icon } from "../../primitives/icons.js";

interface DiffLine {
  kind: "add" | "remove" | "context" | "hunk" | "meta";
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export function parseUnifiedDiff(content: string): DiffLine[] {
  if (!content) return [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;
  return lines.map((line): DiffLine => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      return { kind: "hunk", text: line, oldLine: null, newLine: null };
    }
    if (
      line.startsWith("diff --git") ||
      line.startsWith("index ") ||
      (!inHunk && (line.startsWith("--- ") || line.startsWith("+++ ")))
    ) {
      if (line.startsWith("diff --git")) inHunk = false;
      return { kind: "meta", text: line, oldLine: null, newLine: null };
    }
    if (line.startsWith("\\")) {
      return { kind: "meta", text: line, oldLine: null, newLine: null };
    }
    if (line.startsWith("+")) {
      return {
        kind: "add",
        text: line.slice(1),
        oldLine: null,
        newLine: inHunk ? newLine++ : null,
      };
    }
    if (line.startsWith("-")) {
      return {
        kind: "remove",
        text: line.slice(1),
        oldLine: inHunk ? oldLine++ : null,
        newLine: null,
      };
    }
    return {
      kind: "context",
      text: line.startsWith(" ") ? line.slice(1) : line,
      oldLine: inHunk ? oldLine++ : null,
      newLine: inHunk ? newLine++ : null,
    };
  });
}

function fileFromMeta(text: string): string | undefined {
  if (text.startsWith("diff --git ")) {
    const match = /\sb\/(.+)$/.exec(text);
    return match?.[1];
  }
  if (text.startsWith("--- ") || text.startsWith("+++ ")) {
    const name = text.slice(4).split("\t")[0]!.trim();
    if (!name || name === "/dev/null") return undefined;
    return name.replace(/^[ab]\//, "");
  }
  return undefined;
}

function inferLanguage(lines: DiffLine[]): string {
  const text = lines
    .filter((line) => line.kind !== "meta" && line.kind !== "hunk")
    .map((line) => line.text)
    .join("\n")
    .trim();
  if (/^[[{]/.test(text) && /"[^"]+"\s*:/.test(text)) return "json";
  if (/^\s*(?:def |elif |from \S+ import )/m.test(text)) return "python";
  if (/^\s*(?:<!DOCTYPE html|<html\b)/i.test(text)) return "html";
  return "tsx";
}

interface DiffSection {
  language: string;
  old: number[];
  next: number[];
}

const EMPTY = new Map<number, HighlightToken[]>();

function useDiffHighlight(
  lines: DiffLine[],
  language: string | undefined,
  filename: string | undefined,
): Map<number, HighlightToken[]> {
  const [result, setResult] = useState<{
    lines: DiffLine[];
    language: string | undefined;
    filename: string | undefined;
    tokens: Map<number, HighlightToken[]>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sections: DiffSection[] = [];
    let current: DiffSection | undefined;
    let currentFile = filename;
    let started = false;

    const resolve = (): string =>
      language ||
      languageFromFilename(currentFile) ||
      languageFromFilename(filename) ||
      inferLanguage(lines);

    lines.forEach((line, index) => {
      if (line.kind === "meta") {
        const file = fileFromMeta(line.text);
        if (line.text.startsWith("diff --git ") || (line.text.startsWith("--- ") && started)) {
          current = undefined;
          currentFile = filename;
          started = false;
        }
        if (file) {
          currentFile = file;
          if (current) current.language = resolve();
        }
        return;
      }
      if (line.kind === "hunk") return;
      if (!current) {
        current = { language: resolve(), old: [], next: [] };
        sections.push(current);
      }
      started = true;
      if (line.kind !== "add") current.old.push(index);
      if (line.kind !== "remove") current.next.push(index);
    });

    void import("../../lib/highlighter.js")
      .then(async ({ highlightCode }) => {
        const tokens = new Map<number, HighlightToken[]>();
        for (const section of sections) {
          for (const indices of [section.next, section.old]) {
            if (indices.length === 0) continue;
            const source = indices.map((index) => lines[index]!.text).join("\n");
            const highlighted = await highlightCode(source, section.language);
            if (!highlighted) continue;
            indices.forEach((index, position) => {
              if (indices === section.old && lines[index]!.kind === "context") return;
              const tokensForLine = highlighted[position];
              if (
                tokensForLine &&
                tokensForLine.map((token) => token.content).join("") === lines[index]!.text
              ) {
                tokens.set(index, tokensForLine);
              }
            });
          }
        }
        if (!cancelled) setResult({ lines, language, filename, tokens });
      })
      .catch(() => {
        // Preserve readable plain text when syntax highlighting is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [lines, language, filename]);

  return result &&
    result.lines === lines &&
    result.language === language &&
    result.filename === filename
    ? result.tokens
    : EMPTY;
}

interface SplitRow {
  left: DiffLine | null;
  right: DiffLine | null;
  full?: DiffLine;
}

function buildSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === "hunk" || line.kind === "meta") {
      rows.push({ left: null, right: null, full: line });
      i += 1;
      continue;
    }
    if (line.kind === "context") {
      rows.push({ left: line, right: line });
      i += 1;
      continue;
    }
    const removes: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i]!.kind === "remove") removes.push(lines[i++]!);
    while (i < lines.length && lines[i]!.kind === "add") adds.push(lines[i++]!);
    const count = Math.max(removes.length, adds.length);
    for (let j = 0; j < count; j++) {
      rows.push({ left: removes[j] ?? null, right: adds[j] ?? null });
    }
  }
  return rows;
}

export interface DiffViewerProps {
  content: string;
  label?: string;
  language?: string;
  filename?: string;
}

export default function DiffViewer({
  content,
  label = "Unified diff",
  language,
  filename,
}: DiffViewerProps): ReactElement {
  const [layout, setLayout] = useState<"unified" | "split">("unified");
  const lines = useMemo(() => parseUnifiedDiff(content), [content]);
  const splitRows = useMemo(
    () => (layout === "split" ? buildSplitRows(lines) : []),
    [layout, lines],
  );
  const highlighted = useDiffHighlight(lines, language, filename);
  const indices = useMemo(() => new Map(lines.map((line, index) => [line, index])), [lines]);
  if (lines.length === 0) return <p className="avrel-panel-text">No changes.</p>;
  const file =
    filename ||
    lines
      .filter((line) => line.kind === "meta")
      .map((line) => fileFromMeta(line.text))
      .find(Boolean);

  const highlightCodeLine = (line: DiffLine): ReactNode => {
    const tokens = highlighted.get(indices.get(line) ?? -1);
    if (!tokens || tokens.length === 0) return line.text || " ";
    return tokens.map((token, index) => (
      <span key={index} className="avrel-code-block__token" data-syntax={token.kind}>
        {token.content}
      </span>
    ));
  };
  const added = lines.filter((line) => line.kind === "add").length;
  const removed = lines.filter((line) => line.kind === "remove").length;
  return (
    <div className="avrel-diff-viewer">
      <div className="avrel-diff-viewer__bar">
        <div className="avrel-diff-viewer__stats">
          <span className="avrel-diff-viewer__file" title={file || "diff"}>
            <Icon name={file ? "file" : "code"} size={14} />
            <span className="avrel-diff-viewer__filename">{file || "diff"}</span>
          </span>
          <span
            className="avrel-diff-viewer__stat avrel-diff-viewer__stat--add"
            title={added + (added === 1 ? " addition" : " additions")}
          >
            <span aria-hidden="true">+{added}</span>
            <span className="avrel-visually-hidden">
              {added} {added === 1 ? "addition" : "additions"}
            </span>
          </span>
          <span
            className="avrel-diff-viewer__stat avrel-diff-viewer__stat--remove"
            title={removed + (removed === 1 ? " deletion" : " deletions")}
          >
            <span aria-hidden="true">-{removed}</span>
            <span className="avrel-visually-hidden">
              {removed} {removed === 1 ? "deletion" : "deletions"}
            </span>
          </span>
        </div>
        <div className="avrel-diff-viewer__actions">
          <div className="avrel-diff-viewer__modes" role="group" aria-label="Diff view mode">
            <button
              type="button"
              className="avrel-diff-viewer__mode"
              aria-pressed={layout === "unified"}
              data-active={layout === "unified" ? "true" : undefined}
              onClick={() => setLayout("unified")}
            >
              Unified
            </button>
            <button
              type="button"
              className="avrel-diff-viewer__mode"
              aria-pressed={layout === "split"}
              data-active={layout === "split" ? "true" : undefined}
              onClick={() => setLayout("split")}
            >
              Split
            </button>
          </div>
          <CopyButton getText={() => content} label="Copy diff" iconOnly />
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="avrel-diff-viewer__scroll" role="region" aria-label={label} tabIndex={0}>
        {layout === "unified" ? (
          <table className="avrel-diff-viewer__table">
            <caption className="avrel-visually-hidden">{label}</caption>
            <thead>
              <tr>
                <th scope="col" className="avrel-diff-viewer__number">
                  <span className="avrel-visually-hidden">Old line</span>
                </th>
                <th scope="col" className="avrel-diff-viewer__number">
                  <span className="avrel-visually-hidden">New line</span>
                </th>
                <th scope="col" className="avrel-diff-viewer__marker">
                  <span className="avrel-visually-hidden">Change</span>
                </th>
                <th scope="col" className="avrel-visually-hidden">
                  Content
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={index} data-kind={line.kind}>
                  {line.kind === "hunk" || line.kind === "meta" ? (
                    <td colSpan={4} className="avrel-diff-viewer__code avrel-diff-viewer__hunk">
                      {line.text || " "}
                    </td>
                  ) : (
                    <>
                      <td className="avrel-diff-viewer__number">{line.oldLine ?? ""}</td>
                      <td className="avrel-diff-viewer__number">{line.newLine ?? ""}</td>
                      <td className="avrel-diff-viewer__marker">
                        {line.kind === "add" ? (
                          <>
                            <span aria-hidden="true">+</span>
                            <span className="avrel-visually-hidden">Added</span>
                          </>
                        ) : line.kind === "remove" ? (
                          <>
                            <span aria-hidden="true">-</span>
                            <span className="avrel-visually-hidden">Removed</span>
                          </>
                        ) : null}
                      </td>
                      <td className="avrel-diff-viewer__code">{highlightCodeLine(line)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="avrel-diff-viewer__table avrel-diff-viewer__table--split">
            <caption className="avrel-visually-hidden">{label} (split)</caption>
            <colgroup>
              <col className="avrel-diff-viewer__col-number" />
              <col className="avrel-diff-viewer__col-code" />
              <col className="avrel-diff-viewer__col-number" />
              <col className="avrel-diff-viewer__col-code" />
            </colgroup>
            <tbody>
              {splitRows.map((row, index) =>
                row.full ? (
                  <tr key={index} data-kind={row.full.kind}>
                    <td colSpan={4} className="avrel-diff-viewer__code avrel-diff-viewer__hunk">
                      {row.full.text || " "}
                    </td>
                  </tr>
                ) : (
                  <tr key={index}>
                    <td className="avrel-diff-viewer__number" data-kind={row.left?.kind ?? "empty"}>
                      {row.left?.oldLine ?? ""}
                    </td>
                    <td className="avrel-diff-viewer__code" data-kind={row.left?.kind ?? "empty"}>
                      {row.left ? (
                        <>
                          <span className="avrel-diff-viewer__split-marker" aria-hidden="true">
                            {row.left.kind === "remove" ? "-" : " "}
                          </span>
                          {highlightCodeLine(row.left)}
                        </>
                      ) : (
                        " "
                      )}
                    </td>
                    <td
                      className="avrel-diff-viewer__number"
                      data-kind={row.right?.kind ?? "empty"}
                    >
                      {row.right?.newLine ?? ""}
                    </td>
                    <td className="avrel-diff-viewer__code" data-kind={row.right?.kind ?? "empty"}>
                      {row.right ? (
                        <>
                          <span className="avrel-diff-viewer__split-marker" aria-hidden="true">
                            {row.right.kind === "add" ? "+" : " "}
                          </span>
                          {highlightCodeLine(row.right)}
                        </>
                      ) : (
                        " "
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
