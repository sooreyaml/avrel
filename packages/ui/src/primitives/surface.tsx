"use client";

import { useId, type ReactElement, type ReactNode } from "react";

import { cn } from "../lib/cn.js";
import { useCopy } from "../lib/interaction.js";
import { Button, Input } from "./controls.js";

export type StatusTone = "neutral" | "running" | "success" | "warn" | "error";

export function StatusBadge({
  tone = "neutral",
  children,
  pulse = false,
}: {
  tone?: StatusTone;
  children: ReactNode;
  pulse?: boolean;
}): ReactElement {
  return (
    <span className="avrel-status-badge" data-tone={tone}>
      <span
        className="avrel-status-badge__dot"
        data-pulse={pulse ? "true" : undefined}
        aria-hidden="true"
      />
      {children}
    </span>
  );
}

export function CopyButton({
  getText,
  label = "Copy",
  text = "Copy",
  disabled = false,
}: {
  getText: () => string;
  label?: string;
  text?: string;
  disabled?: boolean;
}): ReactElement {
  const { copy, copyState } = useCopy();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={label}
        disabled={disabled}
        onClick={() => void copy(getText())}
      >
        {copyState === "copied" ? "Copied" : copyState === "error" ? "Copy failed" : text}
      </Button>
      <span className="avrel-visually-hidden" role="status">
        {copyState === "copied"
          ? "Copied to clipboard"
          : copyState === "error"
            ? "Unable to copy"
            : ""}
      </span>
    </>
  );
}

export function ReasonField({
  value,
  onChange,
  label = "Reason (optional)",
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}): ReactElement {
  const id = useId();
  return (
    <div className="avrel-form-field">
      <label className="avrel-form-field__label" htmlFor={id}>
        {label}
      </label>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function ErrorBanner({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="avrel-error-banner" role="alert">
      {children}
    </div>
  );
}

export function panelClass(name: string, className?: string): string {
  return cn("avrel-panel", `avrel-${name}`, className);
}
