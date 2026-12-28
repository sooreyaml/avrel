"use client";

import { forwardRef, useMemo, useState, type ReactNode } from "react";

import { useControllableState } from "../../lib/hooks.js";
import {
  formatDuration,
  isRecord,
  useElapsed,
  type AvrelElementProps,
} from "../../lib/interaction.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../primitives/collapsible.js";
import {
  CopyButton,
  ErrorBanner,
  panelClass,
  StatusBadge,
  type StatusTone,
} from "../../primitives/surface.js";
import { JsonTree, parseJsonValue, serializeJson, type ParsedJson } from "./json-tree.js";

export type AvrelToolCallStatus = "pending" | "running" | "done" | "error";

export interface AvrelToolCall {
  id?: string;
  name: string;
  status: AvrelToolCallStatus;
  args?: unknown;
  argsText?: string;
  argsState?: "parsed" | "streaming" | "malformed";
  output?: unknown;
  error?: string | null;
  duration_ms?: number | null;
  durationMs?: number | null;
  startedAt?: string | null;
}

export interface ToolCallCardProps extends AvrelElementProps {
  call: AvrelToolCall;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  redactKeys?: readonly string[];
  maxOutputHeight?: number;
  /** Initial JSON tab when output is present. Defaults to "all". */
  defaultView?: "all" | "request" | "response";
  /** Receives the call with redacted arguments and output. */
  renderOutput?: (call: AvrelToolCall) => ReactNode;
}

const STATUS: Record<AvrelToolCallStatus, { label: string; tone: StatusTone }> = {
  pending: { label: "Pending", tone: "neutral" },
  running: { label: "Running", tone: "running" },
  done: { label: "Done", tone: "success" },
  error: { label: "Error", tone: "error" },
};

function Value({
  parsed,
  pending,
  label,
}: {
  parsed: ParsedJson;
  pending: boolean;
  label: string;
}): ReactNode {
  if (parsed.kind === "empty") {
    return <p className="avrel-panel-text">{pending ? "Waiting for data…" : "No data."}</p>;
  }
  if (parsed.kind === "raw") {
    return (
      <div className="avrel-panel-body">
        <p className="avrel-panel-label">
          {pending ? "Receiving partial content…" : "Unstructured content"}
        </p>
        <pre className="avrel-panel-code">{parsed.raw}</pre>
      </div>
    );
  }
  return <JsonTree value={parsed.value} label={label} />;
}

export const ToolCallCard = forwardRef<HTMLElement, ToolCallCardProps>(function ToolCallCard(
  {
    call,
    defaultExpanded = false,
    expanded,
    onExpandedChange,
    redactKeys,
    maxOutputHeight = 320,
    defaultView = "all",
    renderOutput,
    className,
    ...rest
  },
  ref,
) {
  const [open, setOpen] = useControllableState(expanded, defaultExpanded, onExpandedChange);
  const [view, setView] = useState<"all" | "request" | "response">(defaultView);
  const hasOutput = call.output !== undefined || Boolean(renderOutput);
  const active = call.status === "pending" || call.status === "running";
  const elapsed = useElapsed(call.status === "running", call.startedAt);
  const status = STATUS[call.status];
  const redactionKey = JSON.stringify(redactKeys ?? []);

  const data = useMemo(() => {
    const keys = JSON.parse(redactionKey) as string[];
    const rawArgs =
      call.args === null || call.args === undefined ? (call.argsText ?? call.args) : call.args;
    const args = parseJsonValue(rawArgs, keys);
    const output = parseJsonValue(call.output, keys);
    let safeArgs: unknown = rawArgs;
    if (keys.length > 0) {
      if (args.kind === "json") safeArgs = args.value;
      else if (args.kind === "raw") safeArgs = args.raw;
    }
    const safeCall: AvrelToolCall =
      keys.length === 0
        ? call
        : {
            ...call,
            args: safeArgs,
            argsText: serializeJson(args),
            output:
              output.kind === "json"
                ? output.value
                : output.kind === "raw"
                  ? output.raw
                  : undefined,
            error:
              typeof call.error === "string" ? redactError(call.error, keys) : (call.error ?? null),
          };
    const errorText =
      call.status === "error"
        ? call.error ||
          (typeof call.output === "string"
            ? call.output
            : isRecord(call.output) && typeof call.output.message === "string"
              ? call.output.message
              : isRecord(call.output) && typeof call.output.error === "string"
                ? call.output.error
                : "The tool call failed.")
        : null;
    return {
      args,
      output,
      safeCall,
      error: errorText ? redactError(errorText, keys) : null,
      copy: serializeJson({
        kind: "json",
        value: {
          arguments: args.kind === "json" ? args.value : args.kind === "raw" ? args.raw : null,
          output: output.kind === "json" ? output.value : output.kind === "raw" ? output.raw : null,
        },
        raw: "",
      }),
    };
  }, [call, redactionKey]);

  const duration = call.duration_ms ?? call.durationMs ?? null;
  const name = call.name || "Tool";

  return (
    <section
      {...rest}
      ref={ref}
      aria-label={rest["aria-label"] ?? `Tool call: ${name}`}
      className={panelClass("tool-call-card", className)}
      data-avrel-component="tool-call-card"
      data-state={call.status}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger
          className="avrel-panel-trigger"
          aria-label={`${name}, ${status.label.toLowerCase()}`}
        >
          <span className="avrel-tool-call-card__name">{name}</span>
          <span className="avrel-tool-call-card__meta">
            {call.status === "running" ? (
              <span className="avrel-spinner" aria-hidden="true" />
            ) : null}
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            {duration !== null ? (
              <span className="avrel-tool-call-card__duration">{formatDuration(duration)}</span>
            ) : call.status === "running" ? (
              <span className="avrel-tool-call-card__duration">{formatDuration(elapsed)}</span>
            ) : null}
          </span>
        </CollapsibleTrigger>
        {data.error ? (
          <div className="avrel-tool-call-card__error">
            <ErrorBanner>{data.error}</ErrorBanner>
          </div>
        ) : null}
        <CollapsibleContent
          className="avrel-panel-body avrel-tool-call-card__body"
          data-disclosure=""
        >
          <div className="avrel-panel-header avrel-tool-call-card__toolbar">
            {hasOutput ? (
              <div
                className="avrel-tool-call-card__tabs"
                role="tablist"
                aria-label={`${name} payload view`}
              >
                {(["all", "request", "response"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={view === tab}
                    data-active={view === tab ? "true" : undefined}
                    className="avrel-tool-call-card__tab"
                    onClick={() => setView(tab)}
                  >
                    {tab === "all" ? "All" : tab === "request" ? "Request" : "Response"}
                  </button>
                ))}
              </div>
            ) : (
              <span className="avrel-panel-label">Request</span>
            )}
            <CopyButton getText={() => data.copy} label="Copy JSON" text="Copy JSON" />
          </div>
          {!hasOutput || view === "all" || view === "request" ? (
            <div className="avrel-tool-call-card__section">
              {hasOutput && view === "all" ? (
                <span className="avrel-panel-label">Request</span>
              ) : null}
              <Value parsed={data.args} pending={active} label={`${name} arguments`} />
            </div>
          ) : null}
          {hasOutput && (view === "all" || view === "response") ? (
            <div className="avrel-tool-call-card__section">
              {view === "all" ? <span className="avrel-panel-label">Response</span> : null}
              {/* eslint-disable jsx-a11y/no-noninteractive-tabindex */}
              <div
                tabIndex={0}
                className="avrel-tool-call-card__output"
                style={{ maxHeight: maxOutputHeight }}
                role="region"
                aria-label={`${name} output`}
              >
                {renderOutput ? (
                  renderOutput(data.safeCall)
                ) : (
                  <Value parsed={data.output} pending={active} label={`${name} output JSON`} />
                )}
              </div>
              {/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
            </div>
          ) : null}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
});

function redactError(text: string, keys: readonly string[]): string {
  if (keys.length === 0) return text;
  const parsed = parseJsonValue(text, keys);
  if (parsed.kind === "raw") return parsed.raw;
  if (parsed.kind === "json") {
    // Preserve ordinary text; only rewrite structured content that contains sensitive keys.
    return serializeJson(parsed) && text.trim().startsWith("{")
      ? JSON.stringify(parsed.value)
      : text;
  }
  return text;
}

export { JsonTree, redactJson, type JsonTreeProps } from "./json-tree.js";
