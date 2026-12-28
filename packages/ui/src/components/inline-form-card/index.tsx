"use client";

import { forwardRef, useId, useRef, useState, type ReactNode } from "react";

import {
  put,
  useCountdown,
  useSubmission,
  type AvrelElementProps,
  type SubmissionOptions,
} from "../../lib/interaction.js";
import { Button, Input, Select } from "../../primitives/controls.js";
import { Checkbox } from "../../primitives/checkbox.js";
import { Icon } from "../../primitives/icons.js";
import { decisionCardClass, ErrorBanner, StatusBadge } from "../../primitives/surface.js";
import { Gate, type GateOptions } from "../../primitives/gate.js";
import {
  initialFormValues,
  validateForm,
  validateFormField,
  type AvrelJsonSchemaSubset,
} from "./schema-validator.js";

export interface InlineFormCardProps extends AvrelElementProps, SubmissionOptions, GateOptions {
  schema: AvrelJsonSchemaSubset;
  initialValues?: Record<string, unknown>;
  onSubmit: (values: Record<string, unknown>) => Promise<void> | void;
  onValuesChange?: (values: Record<string, unknown>) => void;
  submittedValues?: Record<string, unknown> | null;
  submitLabel?: string;
  expiresAt?: string | null;
  /** Optional placeholder text keyed by field name. */
  placeholders?: Readonly<Record<string, string>>;
  /** Optional human-readable labels for enum values, keyed by field name. */
  enumLabels?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  return String(value);
}

export const InlineFormCard = forwardRef<HTMLElement, InlineFormCardProps>(function InlineFormCard(
  {
    schema,
    initialValues,
    onSubmit,
    onValuesChange,
    submittedValues,
    submitLabel = "Submit",
    placeholders,
    enumLabels,
    expiresAt,
    submissionState,
    error,
    disabled,
    presentation,
    open,
    onOpenChange,
    className,
    ...rest
  },
  ref,
) {
  const id = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [values, setValues] = useState(() => initialFormValues(schema, initialValues));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [submitted, setSubmitted] = useState<Record<string, unknown> | null>(null);
  const submission = useSubmission<"submitted">({
    ...(submissionState !== undefined ? { submissionState } : {}),
    ...(error !== undefined ? { error } : {}),
    ...(disabled !== undefined ? { disabled } : {}),
  });
  const countdown = useCountdown(expiresAt, !submission.done && !submission.submitting);
  const expired = !submission.done && !submission.submitting && countdown.expired;
  const locked = submission.locked || expired;
  const fields = Object.entries(schema.properties);
  const required = new Set(schema.required ?? []);

  const change = (name: string, value: unknown) => {
    const next = { ...values };
    put(next, name, value);
    setValues(next);
    setDirty(true);
    onValuesChange?.(next);
    if (attempted) {
      const field = schema.properties[name];
      if (field) {
        const result = validateFormField(name, field, value, required.has(name));
        setErrors((current) => {
          const copy = { ...current };
          if (result.error) put(copy, name, result.error);
          else delete copy[name];
          return copy;
        });
      }
    }
  };

  const submit = () => {
    if (locked || submission.lock.current || countdown.isExpiredNow()) return;
    setAttempted(true);
    const result = validateForm(schema, values);
    setErrors(result.errors);
    if (!result.valid) {
      const first = fields.findIndex(([name]) => result.errors[name] !== undefined);
      const container = formRef.current?.querySelector<HTMLElement>(`[data-form-field="${first}"]`);
      const target = container?.querySelector<HTMLElement>(
        "input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])",
      );
      target?.focus();
      return;
    }
    void submission.submit("submitted", async () => {
      await onSubmit(result.values);
      setSubmitted(result.values);
    });
  };

  const done = submission.done;
  const state = done
    ? "submitted"
    : expired
      ? "expired"
      : submission.submitting
        ? "submitting"
        : Object.keys(errors).length > 0
          ? "invalid"
          : dirty
            ? "dirty"
            : "pristine";
  const title = schema.title || "Additional information";
  const summary = submittedValues ?? submitted ?? values;

  return (
    <Gate presentation={presentation} open={open} onOpenChange={onOpenChange} title={title}>
      <section
        {...rest}
        ref={ref}
        aria-label={rest["aria-label"] ?? title}
        aria-busy={submission.submitting || undefined}
        className={decisionCardClass("inline-form-card", className)}
        data-avrel-component="inline-form-card"
        data-state={state}
      >
        <div className="avrel-panel-header">
          <h3 className="avrel-panel-title">{title}</h3>
          {done ? (
            <StatusBadge tone="success">Submitted</StatusBadge>
          ) : expired ? (
            <StatusBadge>Expired</StatusBadge>
          ) : null}
        </div>
        {schema.description && !done ? (
          <p className="avrel-panel-text">{schema.description}</p>
        ) : null}

        {done ? (
          <dl className="avrel-panel-summary">
            {fields.map(([name, field]) => (
              <div className="avrel-inline-form-card__summary-item" key={name}>
                <dt>{field.title || name}</dt>
                <dd>
                  {field.enum && typeof summary[name] === "string"
                    ? (enumLabels?.[name]?.[summary[name] as string] ?? displayValue(summary[name]))
                    : displayValue(summary[name])}
                </dd>
              </div>
            ))}
          </dl>
        ) : expired ? (
          <p className="avrel-panel-text" role="status">
            This form has expired.
          </p>
        ) : (
          <form
            ref={formRef}
            className="avrel-panel-body"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {fields.length === 0 ? <p className="avrel-panel-text">No fields required.</p> : null}
            {fields.map(([name, field], index) => {
              const fid = `${id}-f${index}`;
              const label = field.title || name;
              const isRequired = required.has(name);
              const message = errors[name];
              const describedBy =
                [field.description ? `${fid}-description` : "", message ? `${fid}-error` : ""]
                  .filter(Boolean)
                  .join(" ") || undefined;
              const value = values[name];
              const common = {
                id: fid,
                disabled: locked,
                "aria-invalid": Boolean(message),
                "aria-describedby": describedBy,
                "aria-required": isRequired || undefined,
              };
              const labelText = (
                <>
                  {label}
                  {isRequired ? <span aria-hidden="true"> *</span> : null}
                </>
              );
              let control: ReactNode;

              if (field.type === "array") {
                const items = Array.isArray(value) ? value.map(String) : [];
                const allowed = field.items?.enum;
                control = (
                  <fieldset
                    id={fid}
                    className="avrel-form-field"
                    aria-describedby={describedBy}
                    aria-invalid={Boolean(message)}
                    disabled={locked}
                  >
                    <legend className="avrel-form-field__label">{labelText}</legend>
                    {allowed ? (
                      allowed.map((option, optionIndex) => {
                        const oid = `${fid}-o${optionIndex}`;
                        const checked = items.includes(option);
                        return (
                          <div className="avrel-choice" key={option} data-selected={checked}>
                            <Checkbox
                              id={oid}
                              checked={checked}
                              disabled={locked}
                              onCheckedChange={(next) =>
                                change(
                                  name,
                                  next === true
                                    ? [...items, option]
                                    : items.filter((item) => item !== option),
                                )
                              }
                            />
                            <label className="avrel-choice__label" htmlFor={oid}>
                              {option}
                            </label>
                          </div>
                        );
                      })
                    ) : (
                      <>
                        {items.map((item, itemIndex) => (
                          <div className="avrel-inline-form-card__array-item" key={itemIndex}>
                            <Input
                              aria-label={`${label} item ${itemIndex + 1}`}
                              value={item}
                              disabled={locked}
                              aria-invalid={Boolean(message)}
                              aria-describedby={describedBy}
                              onChange={(event) =>
                                change(
                                  name,
                                  items.map((current, i) =>
                                    i === itemIndex ? event.target.value : current,
                                  ),
                                )
                              }
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={locked}
                              aria-label={`Remove ${label} item ${itemIndex + 1}`}
                              onClick={() =>
                                change(
                                  name,
                                  items.filter((_, i) => i !== itemIndex),
                                )
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                        <div>
                          <Button
                            size="sm"
                            disabled={locked}
                            aria-label={`Add ${label} item`}
                            onClick={() => change(name, [...items, ""])}
                          >
                            Add item
                          </Button>
                        </div>
                      </>
                    )}
                  </fieldset>
                );
              } else if (field.type === "boolean") {
                control = (
                  <div className="avrel-choice" data-selected={value === true}>
                    <Checkbox
                      {...common}
                      checked={value === true}
                      onCheckedChange={(next) => change(name, next === true)}
                    />
                    <label className="avrel-choice__label" htmlFor={fid}>
                      {labelText}
                    </label>
                  </div>
                );
              } else if (
                field.enum &&
                field.enum.length >= 2 &&
                field.enum.length <= 4 &&
                field.enum.every((option) => (enumLabels?.[name]?.[option] ?? option).length <= 24)
              ) {
                const options = field.enum;
                control = (
                  <fieldset
                    className="avrel-form-field avrel-inline-form-card__fieldset"
                    aria-describedby={describedBy}
                    aria-invalid={Boolean(message)}
                    disabled={locked}
                  >
                    <legend className="avrel-form-field__label">{labelText}</legend>
                    <div
                      className="avrel-inline-form-card__segments"
                      data-invalid={message ? "true" : undefined}
                    >
                      {options.map((option, optionIndex) => {
                        const oid = optionIndex === 0 ? fid : fid + "-o" + optionIndex;
                        const checked =
                          value !== undefined && value !== null && String(value) === option;
                        return (
                          <label
                            key={option}
                            className="avrel-inline-form-card__segment"
                            data-selected={checked ? "true" : undefined}
                          >
                            <input
                              id={oid}
                              type="radio"
                              className="avrel-inline-form-card__radio"
                              name={fid}
                              value={option}
                              checked={checked}
                              disabled={locked}
                              aria-describedby={describedBy}
                              onChange={() => change(name, option)}
                            />
                            <span>{enumLabels?.[name]?.[option] ?? option}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              } else if (field.enum) {
                control = (
                  <>
                    <label className="avrel-form-field__label" htmlFor={fid}>
                      {labelText}
                    </label>
                    <div className="avrel-inline-form-card__select-wrap">
                      <Select
                        {...common}
                        className="avrel-inline-form-card__select"
                        value={value === undefined || value === null ? "" : String(value)}
                        onChange={(event) => change(name, event.target.value)}
                      >
                        <option value="">Select…</option>
                        {field.enum.map((option) => (
                          <option key={option} value={option}>
                            {enumLabels?.[name]?.[option] ?? option}
                          </option>
                        ))}
                      </Select>
                      <span className="avrel-inline-form-card__select-chevron" aria-hidden="true">
                        <Icon name="chevronDown" size={15} />
                      </span>
                    </div>
                  </>
                );
              } else {
                const numeric = field.type === "number" || field.type === "integer";
                const type = numeric
                  ? "number"
                  : field.format === "email"
                    ? "email"
                    : field.format === "uri"
                      ? "url"
                      : field.format === "date"
                        ? "date"
                        : "text";
                control = (
                  <>
                    <label className="avrel-form-field__label" htmlFor={fid}>
                      {labelText}
                    </label>
                    <Input
                      {...common}
                      type={type}
                      placeholder={
                        placeholders?.[name] ??
                        (type === "date" ? undefined : "Enter " + label.toLowerCase())
                      }
                      value={value === undefined || value === null ? "" : String(value)}
                      min={numeric ? field.minimum : undefined}
                      max={numeric ? field.maximum : undefined}
                      step={numeric ? (field.type === "integer" ? 1 : "any") : undefined}
                      minLength={!numeric ? field.minLength : undefined}
                      maxLength={!numeric ? field.maxLength : undefined}
                      pattern={!numeric ? field.pattern : undefined}
                      onChange={(event) => change(name, event.target.value)}
                    />
                  </>
                );
              }

              return (
                <div className="avrel-form-field" key={name} data-form-field={index}>
                  {control}
                  {field.description ? (
                    <p id={`${fid}-description`} className="avrel-panel-label">
                      {field.description}
                    </p>
                  ) : null}
                  {message ? (
                    <p id={`${fid}-error`} className="avrel-form-field__error">
                      {message}
                    </p>
                  ) : null}
                </div>
              );
            })}
            {submission.error ? <ErrorBanner>{submission.error}</ErrorBanner> : null}
            <div className="avrel-panel-actions" data-align="end">
              <Button
                type="submit"
                variant="primary"
                disabled={disabled}
                aria-disabled={locked || undefined}
              >
                {submission.submitting ? (
                  <span className="avrel-spinner" aria-hidden="true" />
                ) : null}
                {submitLabel}
              </Button>
            </div>
          </form>
        )}
      </section>
    </Gate>
  );
});

export {
  validateForm,
  validateFormField,
  type AvrelJsonSchemaField,
  type AvrelJsonSchemaSubset,
  type FormValidationResult,
} from "./schema-validator.js";
