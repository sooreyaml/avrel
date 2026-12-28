"use client";

import { Icon } from "../../primitives/icons.js";

import { useId, useState, type ReactElement } from "react";

import { isRecord, put } from "../../lib/interaction.js";

export const REDACTED = "[REDACTED]";

function keySet(keys: readonly string[]): Set<string> {
  return new Set(keys.map((key) => key.toLowerCase()));
}

/** Recursively mask matching keys without mutating the input. Cycles are replaced safely. */
export function redactJson(value: unknown, redactKeys: readonly string[] = []): unknown {
  const keys = keySet(redactKeys);
  const ancestors = new Set<object>();
  const visit = (current: unknown, depth: number): unknown => {
    if (typeof current === "bigint") return current.toString();
    if (typeof current === "function" || typeof current === "symbol") return undefined;
    if (current === null || typeof current !== "object") return current;
    if (ancestors.has(current)) return "[Circular]";
    if (depth > 50) return "[Max depth]";
    ancestors.add(current);
    let result: unknown;
    if (Array.isArray(current)) {
      result = current.map((item) => {
        const child = visit(item, depth + 1);
        return child === undefined ? null : child;
      });
    } else {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(current)) {
        put(out, key, keys.has(key.toLowerCase()) ? REDACTED : visit(child, depth + 1));
      }
      result = out;
    }
    ancestors.delete(current);
    return result;
  };
  return visit(value, 0);
}

/**
 * Redact a partial or malformed JSON document. When the end of a sensitive value cannot be
 * determined, everything remaining is hidden.
 */
export function redactPartialJson(text: string, redactKeys: readonly string[] = []): string {
  if (redactKeys.length === 0) return text;
  const keys = keySet(redactKeys);
  let out = "";
  let i = 0;

  const readString = (start: number): { end: number; closed: boolean } => {
    let j = start + 1;
    while (j < text.length) {
      if (text[j] === "\\") {
        j += 2;
        continue;
      }
      if (text[j] === '"') return { end: j + 1, closed: true };
      j++;
    }
    return { end: text.length, closed: false };
  };

  while (i < text.length) {
    const char = text[i];
    if (char !== '"') {
      out += char;
      i++;
      continue;
    }
    const token = readString(i);
    const raw = text.slice(i, token.end);
    out += raw;
    i = token.end;
    if (!token.closed) break;
    let j = i;
    while (j < text.length && /\s/.test(text[j] ?? "")) j++;
    if (text[j] !== ":") continue;
    let key: string;
    try {
      key = JSON.parse(raw) as string;
    } catch {
      continue;
    }
    if (!keys.has(key.toLowerCase())) continue;
    j++;
    while (j < text.length && /\s/.test(text[j] ?? "")) j++;
    out += text.slice(i, j) + JSON.stringify(REDACTED);
    i = j;
    if (i >= text.length) break;

    let depth = 0;
    let ended = false;
    while (i < text.length) {
      const c = text[i] ?? "";
      if (c === '"') {
        const s = readString(i);
        i = s.end;
        if (!s.closed) break;
        continue;
      }
      if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        if (depth === 0) {
          ended = true;
          break;
        }
        depth--;
        if (depth === 0) {
          i++;
          ended = true;
          break;
        }
      } else if (c === "," && depth === 0) {
        ended = true;
        break;
      }
      i++;
    }
    if (!ended) break;
  }
  return out;
}

export interface ParsedJson {
  kind: "json" | "raw" | "empty";
  value: unknown;
  raw: string;
}

export function parseJsonValue(value: unknown, redactKeys: readonly string[] = []): ParsedJson {
  if (value === undefined) return { kind: "empty", value: undefined, raw: "" };
  if (typeof value === "string") {
    if (value.trim() === "") return { kind: "empty", value: undefined, raw: "" };
    try {
      const parsed: unknown = JSON.parse(value);
      return { kind: "json", value: redactJson(parsed, redactKeys), raw: "" };
    } catch {
      return { kind: "raw", value: undefined, raw: redactPartialJson(value, redactKeys) };
    }
  }
  return { kind: "json", value: redactJson(value, redactKeys), raw: "" };
}

export function serializeJson(parsed: ParsedJson): string {
  if (parsed.kind === "raw") return parsed.raw;
  if (parsed.kind === "empty") return "";
  try {
    return JSON.stringify(parsed.value, null, 2) ?? "";
  } catch {
    return "";
  }
}

export interface JsonTreeProps {
  value: unknown;
  redactKeys?: readonly string[];
  defaultExpandedDepth?: number;
  label?: string;
}

function JsonNode({
  name,
  value,
  depth,
  defaultExpandedDepth,
}: {
  name?: string;
  value: unknown;
  depth: number;
  defaultExpandedDepth: number;
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(depth < defaultExpandedDepth);
  const container = value !== null && typeof value === "object";
  const prefix = name !== undefined ? <span className="avrel-json-tree__key">{name}: </span> : null;

  if (!container) {
    const type = value === null ? "null" : typeof value;
    const redacted = value === REDACTED;
    return (
      <div className="avrel-json-tree__leaf">
        {prefix}
        <span className="avrel-json-tree__value" data-type={redacted ? "redacted" : type}>
          {typeof value === "string" && !redacted ? JSON.stringify(value) : String(value)}
        </span>
      </div>
    );
  }

  const entries: [string, unknown][] = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : isRecord(value)
      ? Object.entries(value)
      : [];
  const summary = Array.isArray(value)
    ? `[${entries.length} ${entries.length === 1 ? "item" : "items"}]`
    : `{${entries.length} ${entries.length === 1 ? "field" : "fields"}}`;

  if (entries.length === 0) {
    return (
      <div className="avrel-json-tree__leaf">
        {prefix}
        <span className="avrel-json-tree__value">{Array.isArray(value) ? "[]" : "{}"}</span>
      </div>
    );
  }

  if (depth === 0 && name === undefined) {
    return (
      <ul className="avrel-json-tree__children avrel-json-tree__children--root">
        {entries.map(([key, child]) => (
          <li key={key}>
            <JsonNode
              name={key}
              value={child}
              depth={depth + 1}
              defaultExpandedDepth={defaultExpandedDepth}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="avrel-json-tree__branch">
      <button
        type="button"
        className="avrel-json-tree__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" && !open) {
            event.preventDefault();
            setOpen(true);
          } else if (event.key === "ArrowLeft" && open) {
            event.preventDefault();
            setOpen(false);
          }
        }}
      >
        <span className="avrel-json-tree__chevron" aria-hidden="true">
          <Icon
            name="chevronRight"
            size={12}
            className="avrel-chevron"
            data-open={open ? "true" : undefined}
          />
        </span>
        {prefix}
        <span className="avrel-json-tree__count">{summary}</span>
      </button>
      <ul id={id} className="avrel-json-tree__children" hidden={!open}>
        {open
          ? entries.map(([key, child]) => (
              <li key={key}>
                <JsonNode
                  name={key}
                  value={child}
                  depth={depth + 1}
                  defaultExpandedDepth={defaultExpandedDepth}
                />
              </li>
            ))
          : null}
      </ul>
    </div>
  );
}

export function JsonTree({
  value,
  redactKeys = [],
  defaultExpandedDepth = 2,
  label = "JSON",
}: JsonTreeProps): ReactElement {
  return (
    <div className="avrel-json-tree" role="group" aria-label={label}>
      <div className="avrel-json-tree__header" aria-hidden="true">
        <Icon name="code" size={14} />
        <span>json</span>
      </div>
      <div className="avrel-json-tree__body">
        <JsonNode
          value={redactJson(value, redactKeys)}
          depth={0}
          defaultExpandedDepth={defaultExpandedDepth}
        />
      </div>
    </div>
  );
}
