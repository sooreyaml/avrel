import type { JsonSchemaField, JsonSchemaSubset } from "@avrel/protocol";

import { put } from "../../lib/interaction.js";

export type AvrelJsonSchemaField = JsonSchemaField;
export type AvrelJsonSchemaSubset = JsonSchemaSubset;

export interface FormValidationResult {
  valid: boolean;
  values: Record<string, unknown>;
  errors: Record<string, string>;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export function validateFormField(
  name: string,
  field: AvrelJsonSchemaField,
  value: unknown,
  required: boolean,
): { value?: unknown; error?: string; omit?: boolean } {
  const label = field.title || name;
  if (isEmpty(value)) {
    if (required) return { error: `${label} is required.` };
    return { omit: true };
  }

  let result: unknown = value;
  switch (field.type) {
    case "string": {
      if (typeof value !== "string") return { error: `${label} must be text.` };
      const length = Array.from(value).length;
      if (field.minLength !== undefined && length < field.minLength)
        return { error: `${label} must be at least ${field.minLength} characters.` };
      if (field.maxLength !== undefined && length > field.maxLength)
        return { error: `${label} must be at most ${field.maxLength} characters.` };
      if (field.pattern !== undefined) {
        try {
          if (!new RegExp(field.pattern, "u").test(value))
            return { error: `${label} does not match the required format.` };
        } catch {
          return { error: `${label} has an invalid validation pattern.` };
        }
      }
      if (field.format === "email") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
          return { error: "Enter a valid email address." };
      } else if (field.format === "uri") {
        try {
          if (!/^[a-z][a-z\d+.-]*:/i.test(value) || /\s/.test(value)) throw new Error("uri");
          const url = new URL(value);
          if (
            url.protocol === "javascript:" ||
            url.protocol === "data:" ||
            url.protocol === "vbscript:"
          )
            return { error: "Enter a safe URI." };
        } catch {
          return { error: "Enter a valid URI." };
        }
      } else if (field.format === "date") {
        if (!validDate(value)) return { error: "Enter a valid date (YYYY-MM-DD)." };
      }
      break;
    }
    case "number":
    case "integer": {
      let number: number;
      if (typeof value === "number") number = value;
      else if (typeof value === "string" && value.trim() !== "") number = Number(value);
      else return { error: `${label} must be a number.` };
      if (!Number.isFinite(number)) return { error: `${label} must be a number.` };
      if (field.type === "integer" && !Number.isInteger(number))
        return { error: `${label} must be a whole number.` };
      if (field.minimum !== undefined && number < field.minimum)
        return { error: `${label} must be at least ${field.minimum}.` };
      if (field.maximum !== undefined && number > field.maximum)
        return { error: `${label} must be at most ${field.maximum}.` };
      result = number;
      break;
    }
    case "boolean":
      if (typeof value !== "boolean") return { error: `${label} must be true or false.` };
      break;
    case "array": {
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string"))
        return { error: `${label} must be a list of text values.` };
      const items = value as string[];
      if (required && items.length === 0) return { error: `${label} is required.` };
      if (items.some((item) => item.trim() === ""))
        return { error: `Remove or complete empty items in ${label}.` };
      const allowed = field.items?.enum;
      if (allowed && items.some((item) => !allowed.includes(item)))
        return { error: `Select valid options for ${label}.` };
      break;
    }
    default: {
      const exhaustive: never = field.type;
      return { error: `Unsupported field type: ${String(exhaustive)}` };
    }
  }

  if (field.enum && !field.enum.includes(String(result))) {
    return { error: `Select a valid option for ${label}.` };
  }
  return { value: result };
}

export function validateForm(
  schema: AvrelJsonSchemaSubset,
  input: Record<string, unknown>,
): FormValidationResult {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const required = new Set(schema.required ?? []);
  for (const [name, field] of Object.entries(schema.properties)) {
    const value = Object.prototype.hasOwnProperty.call(input, name) ? input[name] : undefined;
    const result = validateFormField(name, field, value, required.has(name));
    if (result.error) put(errors, name, result.error);
    else if (!result.omit) put(values, name, result.value);
  }
  return { valid: Object.keys(errors).length === 0, values, errors };
}

export function initialFormValues(
  schema: AvrelJsonSchemaSubset,
  initial: Record<string, unknown> = {},
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(schema.properties)) {
    if (Object.prototype.hasOwnProperty.call(initial, name)) put(values, name, initial[name]);
    else if (field.default !== undefined) put(values, name, field.default);
    else if (field.type === "boolean") put(values, name, false);
    else if (field.type === "array") put(values, name, []);
    else put(values, name, "");
  }
  return values;
}
