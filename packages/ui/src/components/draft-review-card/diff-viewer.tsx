"use client";

import { useMemo, useState, type ReactElement, type ReactNode } from "react";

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

const TOKEN_RE =
  /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|export|from|const|let|var|function|return|async|await|if|else|for|while|switch|case|break|type|interface|class|extends|new|try|catch|throw|def|None|True|False|true|false|null|undefined)\b|\b\d+(?:\.\d+)?\b|\b[A-Z][A-Za-z0-9_]*\b)/g;

function highlightCodeLine(text: string): ReactNode {
  if (!text) return " ";
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  let idx = 0;
  while ((match = TOKEN_RE.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    let kind: "comment" | "string" | "number" | "keyword" | "type" = "keyword";
    if (token.startsWith("//") || token.startsWith("#")) kind = "comment";
    else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`"))
      kind = "string";
    else if (/^\d/.test(token)) kind = "number";
    else if (/^[A-Z]/.test(token) && token !== "True" && token !== "False" && token !== "None") {
      kind = "type";
    }
    parts.push(
      <span key={idx++} className={`avrel-diff-tok avrel-diff-tok--${kind}`}>
        {token}
      </span>,
    );
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length > 0 ? parts : " ";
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
}

export default function DiffViewer({
  content,
  label = "Unified diff",
}: DiffViewerProps): ReactElement {
  const [layout, setLayout] = useState<"unified" | "split">("unified");
  const lines = useMemo(() => parseUnifiedDiff(content), [content]);
  const splitRows = useMemo(
    () => (layout === "split" ? buildSplitRows(lines) : []),
    [layout, lines],
  );
  if (lines.length === 0) return <p className="avrel-panel-text">No changes.</p>;
  const added = lines.filter((line) => line.kind === "add").length;
  const removed = lines.filter((line) => line.kind === "remove").length;
  return (
    <div className="avrel-diff-viewer">
      <div className="avrel-diff-viewer__bar">
        <div className="avrel-diff-viewer__stats">
          <span className="avrel-diff-viewer__stat avrel-diff-viewer__stat--add">
            {added} {added === 1 ? "addition" : "additions"}
          </span>
          <span className="avrel-diff-viewer__stat avrel-diff-viewer__stat--remove">
            {removed} {removed === 1 ? "deletion" : "deletions"}
          </span>
        </div>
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
                  <span aria-hidden="true">−</span>
                </th>
                <th scope="col" className="avrel-diff-viewer__number">
                  <span className="avrel-visually-hidden">New line</span>
                  <span aria-hidden="true">+</span>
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
                  <td className="avrel-diff-viewer__code">
                    {line.kind === "hunk" || line.kind === "meta"
                      ? line.text || " "
                      : highlightCodeLine(line.text)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="avrel-diff-viewer__table avrel-diff-viewer__table--split">
            <caption className="avrel-visually-hidden">{label} (split)</caption>
            <tbody>
              {splitRows.map((row, index) =>
                row.full ? (
                  <tr key={index} data-kind={row.full.kind}>
                    <td colSpan={4} className="avrel-diff-viewer__code">
                      {row.full.text || " "}
                    </td>
                  </tr>
                ) : (
                  <tr key={index}>
                    <td className="avrel-diff-viewer__number" data-kind={row.left?.kind ?? "empty"}>
                      {row.left?.oldLine ?? ""}
                    </td>
                    <td className="avrel-diff-viewer__code" data-kind={row.left?.kind ?? "empty"}>
                      {row.left ? highlightCodeLine(row.left.text) : " "}
                    </td>
                    <td
                      className="avrel-diff-viewer__number"
                      data-kind={row.right?.kind ?? "empty"}
                    >
                      {row.right?.newLine ?? ""}
                    </td>
                    <td className="avrel-diff-viewer__code" data-kind={row.right?.kind ?? "empty"}>
                      {row.right ? highlightCodeLine(row.right.text) : " "}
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
