"use client";

import { useId, useState, type ReactElement } from "react";

import { isRecord, put } from "../../lib/interaction.js";
import { Button, Input, Select, Textarea } from "../../primitives/controls.js";

export interface ArgDraft {
  mode: "fields" | "json";
  fields: Record<string, string>;
  json: string;
}

export function createArgDraft(
  args: Record<string, unknown>,
  editable: readonly string[],
): ArgDraft {
  const fields: Record<string, string> = {};
  const subset: Record<string, unknown> = {};
  for (const key of editable) {
    const value = Object.prototype.hasOwnProperty.call(args, key) ? args[key] : "";
    put(fields, key, typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? ""));
    put(subset, key, value);
  }
  return { mode: "fields", fields, json: JSON.stringify(subset, null, 2) };
}

export type ArgValidation =
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; errors: Record<string, string>; error?: string };

function sameType(original: unknown, next: unknown): boolean {
  if (original === null || original === undefined) return true;
  if (Array.isArray(original)) return Array.isArray(next);
  if (typeof original === "object") return isRecord(next);
  return typeof original === typeof next;
}

export function validateArgDraft(
  args: Record<string, unknown>,
  editable: readonly string[],
  draft: ArgDraft,
): ArgValidation {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) put(result, key, value);
  const errors: Record<string, string> = {};

  if (draft.mode === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft.json);
    } catch {
      return { ok: false, errors, error: "Enter valid JSON before approving." };
    }
    if (!isRecord(parsed)) {
      return { ok: false, errors, error: "Editable arguments must be a JSON object." };
    }
    for (const key of Object.keys(parsed)) {
      if (!editable.includes(key)) {
        return { ok: false, errors, error: `The field "${key}" cannot be edited.` };
      }
    }
    for (const key of editable) {
      if (!Object.prototype.hasOwnProperty.call(parsed, key)) {
        return { ok: false, errors, error: `The field "${key}" is missing.` };
      }
      const original = args[key];
      if (!sameType(original, parsed[key])) {
        return {
          ok: false,
          errors,
          error: `The field "${key}" must remain a ${Array.isArray(original) ? "array" : typeof original}.`,
        };
      }
      put(result, key, parsed[key]);
    }
    return { ok: true, args: result };
  }

  for (const key of editable) {
    const text = draft.fields[key] ?? "";
    const original = Object.prototype.hasOwnProperty.call(args, key) ? args[key] : "";
    if (typeof original === "string") {
      put(result, key, text);
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      if (!sameType(original, parsed)) throw new Error("type");
      if (typeof parsed === "number" && !Number.isFinite(parsed)) throw new Error("number");
      put(result, key, parsed);
    } catch {
      const expected = Array.isArray(original)
        ? "a JSON array"
        : original === null
          ? "valid JSON"
          : typeof original === "object"
            ? "a JSON object"
            : typeof original === "number"
              ? "a number"
              : "valid JSON";
      put(errors, key, `Enter ${expected}.`);
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, args: result };
}

export function ArgEditor({
  args,
  editable,
  draft,
  onChange,
  errors,
  error,
  disabled,
}: {
  args: Record<string, unknown>;
  editable: readonly string[];
  draft: ArgDraft;
  onChange: (draft: ArgDraft) => void;
  errors: Record<string, string>;
  error?: string | undefined;
  disabled: boolean;
}): ReactElement {
  const id = useId();
  const [switchError, setSwitchError] = useState<string | null>(null);

  const switchMode = () => {
    const validation = validateArgDraft(args, editable, draft);
    if (!validation.ok) {
      setSwitchError("Fix the current values before switching editor modes.");
      return;
    }
    setSwitchError(null);
    const next = createArgDraft(validation.args, editable);
    onChange({ ...next, mode: draft.mode === "fields" ? "json" : "fields" });
  };

  return (
    <div className="avrel-panel-body">
      <div className="avrel-panel-header">
        <span className="avrel-panel-label">Edit arguments</span>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={switchMode}>
          {draft.mode === "fields" ? "Edit as JSON" : "Edit as fields"}
        </Button>
      </div>
      {draft.mode === "json" ? (
        <div className="avrel-form-field">
          <label className="avrel-form-field__label" htmlFor={`${id}-json`}>
            Editable arguments (JSON)
          </label>
          <Textarea
            id={`${id}-json`}
            className="avrel-approval-card__json"
            rows={6}
            value={draft.json}
            disabled={disabled}
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-json-error` : undefined}
            onChange={(event) => onChange({ ...draft, json: event.target.value })}
          />
          {error ? (
            <p id={`${id}-json-error`} className="avrel-form-field__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        editable.map((key, index) => {
          const fieldId = `${id}-field-${index}`;
          const original = args[key];
          const value = draft.fields[key] ?? "";
          const fieldError = errors[key];
          const common = {
            id: fieldId,
            disabled,
            "aria-invalid": Boolean(fieldError),
            "aria-describedby": fieldError ? `${fieldId}-error` : undefined,
          };
          const change = (text: string) => {
            const fields = { ...draft.fields };
            put(fields, key, text);
            onChange({ ...draft, fields });
          };
          return (
            <div className="avrel-form-field" key={key}>
              <label className="avrel-form-field__label" htmlFor={fieldId}>
                {key}
              </label>
              {typeof original === "boolean" ? (
                <Select {...common} value={value} onChange={(event) => change(event.target.value)}>
                  <option value="true">True</option>
                  <option value="false">False</option>
                </Select>
              ) : original !== null && typeof original === "object" ? (
                <Textarea
                  {...common}
                  className="avrel-approval-card__json"
                  rows={4}
                  value={value}
                  spellCheck={false}
                  onChange={(event) => change(event.target.value)}
                />
              ) : (
                <Input
                  {...common}
                  value={value}
                  inputMode={typeof original === "number" ? "decimal" : undefined}
                  onChange={(event) => change(event.target.value)}
                />
              )}
              {fieldError ? (
                <p id={`${fieldId}-error`} className="avrel-form-field__error">
                  {fieldError}
                </p>
              ) : null}
            </div>
          );
        })
      )}
      {switchError ? (
        <p className="avrel-form-field__error" role="alert">
          {switchError}
        </p>
      ) : null}
    </div>
  );
}
