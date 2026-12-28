"use client";

import { useId, type ReactElement, type ReactNode } from "react";

import { cn } from "../lib/cn.js";
import { useCopy } from "../lib/interaction.js";
import { Button, Input } from "./controls.js";
import { Icon } from "./icons.js";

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
  iconOnly = false,
}: {
  getText: () => string;
  label?: string;
  text?: string;
  disabled?: boolean;
  iconOnly?: boolean;
}): ReactElement {
  const { copy, copyState } = useCopy();
  const isCopied = copyState === "copied";
  return (
    <>
      <Button
        size={iconOnly ? "icon" : "sm"}
        variant="ghost"
        aria-label={label}
        title={isCopied ? "Copied" : label}
        disabled={disabled}
        className="avrel-copy-button"
        data-copied={isCopied ? "true" : undefined}
        onClick={() => void copy(getText())}
      >
        <Icon name={isCopied ? "check" : "copy"} size={14} />
        {!iconOnly ? (
          <span>{isCopied ? "Copied" : copyState === "error" ? "Copy failed" : text}</span>
        ) : null}
      </Button>
      <span className="avrel-visually-hidden" role="status">
        {isCopied ? "Copied to clipboard" : copyState === "error" ? "Unable to copy" : ""}
      </span>
    </>
  );
}

export function ReasonField({
  value,
  onChange,
  label = "Reason (optional)",
  placeholder = "Add a brief note…",
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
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
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function ErrorBanner({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="avrel-error-banner" role="alert">
      <Icon name="alertCircle" size={16} />
      <span>{children}</span>
    </div>
  );
}

export function panelClass(name: string, className?: string): string {
  return cn("avrel-panel", `avrel-${name}`, className);
}

export function decisionCardClass(name: string, className?: string): string {
  return cn("avrel-decision-card", `avrel-${name}`, className);
}
