"use client";

import { useMemo, type ReactElement } from "react";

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

export interface DiffViewerProps {
  content: string;
  label?: string;
}

export default function DiffViewer({
  content,
  label = "Unified diff",
}: DiffViewerProps): ReactElement {
  const lines = useMemo(() => parseUnifiedDiff(content), [content]);
  if (lines.length === 0) return <p className="avrel-panel-text">No changes.</p>;
  const added = lines.filter((line) => line.kind === "add").length;
  const removed = lines.filter((line) => line.kind === "remove").length;
  return (
    <div className="avrel-diff-viewer">
      <div className="avrel-diff-viewer__stats">
        <span>
          {added} {added === 1 ? "addition" : "additions"}
        </span>
        <span>
          {removed} {removed === 1 ? "deletion" : "deletions"}
        </span>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="avrel-diff-viewer__scroll" role="region" aria-label={label} tabIndex={0}>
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
                <td className="avrel-diff-viewer__code">{line.text || " "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
