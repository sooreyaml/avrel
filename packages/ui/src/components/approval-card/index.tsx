"use client";

import { forwardRef, useId, useState } from "react";

import {
  formatCountdown,
  useCountdown,
  useSubmission,
  type AvrelElementProps,
  type SubmissionOptions,
} from "../../lib/interaction.js";
import { Button } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import {
  decisionCardClass,
  ErrorBanner,
  ReasonField,
  type StatusTone,
} from "../../primitives/surface.js";
import { Gate, type GateOptions } from "../../primitives/gate.js";
import { JsonTree } from "../tool-call-card/json-tree.js";
import { ArgEditor, createArgDraft, validateArgDraft, type ArgDraft } from "./arg-editor.js";

export interface AvrelApprovalRequest {
  id?: string;
  tool_name: string;
  title?: string | null;
  description?: string | null;
  args: Record<string, unknown>;
  editable_fields?: readonly string[];
  expires_at?: string | null;
}

export type ApprovalDecision = "approved" | "denied" | "expired" | "resolved";

export interface ApprovalCardProps extends AvrelElementProps, SubmissionOptions, GateOptions {
  request: AvrelApprovalRequest;
  onApprove: (editedArgs?: Record<string, unknown>) => Promise<void> | void;
  onDeny: (reason?: string) => Promise<void> | void;
  editableFields?: readonly string[];
  decision?: ApprovalDecision;
  redactKeys?: readonly string[];
  allowDenialReason?: boolean;
}

type ApprovalState =
  | "pending"
  | "editing-args"
  | "submitting"
  | "approved"
  | "denied"
  | "expired"
  | "resolved"
  | "error";

const BADGE: Record<ApprovalState, { label: string; tone: StatusTone }> = {
  pending: { label: "Approval required", tone: "warn" },
  "editing-args": { label: "Editing arguments", tone: "warn" },
  submitting: { label: "Submitting", tone: "running" },
  approved: { label: "Approved", tone: "success" },
  denied: { label: "Denied", tone: "error" },
  expired: { label: "Expired", tone: "neutral" },
  resolved: { label: "Resolved", tone: "neutral" },
  error: { label: "Submission failed", tone: "error" },
};

const EMPTY: readonly string[] = [];

export const ApprovalCard = forwardRef<HTMLElement, ApprovalCardProps>(function ApprovalCard(
  {
    request,
    onApprove,
    onDeny,
    editableFields,
    decision,
    redactKeys,
    allowDenialReason = true,
    submissionState,
    error,
    disabled,
    presentation,
    open,
    onOpenChange,
    className,
    onKeyDown,
    ...rest
  },
  ref,
) {
  const id = useId();
  const editable = editableFields ?? request.editable_fields ?? EMPTY;
  const submission = useSubmission<"approved" | "denied">({
    ...(submissionState !== undefined ? { submissionState } : {}),
    ...(error !== undefined ? { error } : {}),
    ...(disabled !== undefined ? { disabled } : {}),
  });
  const [draft, setDraft] = useState<ArgDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | undefined>();
  const [reason, setReason] = useState("");
  const [showDenyReason, setShowDenyReason] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [sentArgs, setSentArgs] = useState<Record<string, unknown> | null>(null);

  const finalDecision: ApprovalDecision | null =
    decision ?? (submission.done ? (submission.action ?? "resolved") : null);
  const countdown = useCountdown(request.expires_at, !finalDecision && !submission.submitting);
  const expired = !finalDecision && !submission.submitting && countdown.expired;

  let state: ApprovalState;
  if (finalDecision) state = finalDecision;
  else if (submission.submitting) state = "submitting";
  else if (expired) state = "expired";
  else if (submission.error) state = "error";
  else if (draft) state = "editing-args";
  else state = "pending";

  const locked = submission.locked || Boolean(finalDecision) || expired;
  const terminal = Boolean(finalDecision) || expired;

  const approve = () => {
    if (locked || submission.lock.current) return;
    if (countdown.isExpiredNow()) {
      setValidationError("This approval request has expired.");
      return;
    }
    let edited: Record<string, unknown> | undefined;
    if (draft) {
      const result = validateArgDraft(request.args, editable, draft);
      if (!result.ok) {
        setErrors(result.errors);
        setValidationError(result.error);
        return;
      }
      edited = result.args;
    }
    setErrors({});
    setValidationError(undefined);
    const payload = edited;
    void submission.submit("approved", async () => {
      if (payload !== undefined) await onApprove(payload);
      else await onApprove();
      if (payload !== undefined) setSentArgs(payload);
    });
  };

  const deny = () => {
    if (locked || submission.lock.current) return;
    if (countdown.isExpiredNow()) {
      setValidationError("This approval request has expired.");
      return;
    }
    if (allowDenialReason && !showDenyReason) {
      setShowDenyReason(true);
      return;
    }
    const trimmed = reason.trim();
    void submission.submit("denied", () => (trimmed ? onDeny(trimmed) : onDeny()));
  };

  const title = request.title || `Approve ${request.tool_name}?`;
  const busy = submission.submitting && !finalDecision;

  return (
    <Gate presentation={presentation} open={open} onOpenChange={onOpenChange} title={title}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Delegated keyboard shortcut. */}
      <section
        {...rest}
        ref={ref}
        aria-label={rest["aria-label"] ?? "Tool approval required"}
        aria-describedby={request.description ? `${id}-description` : rest["aria-describedby"]}
        aria-busy={busy || undefined}
        className={decisionCardClass("approval-card", className)}
        data-avrel-component="approval-card"
        data-state={state}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (
            !event.defaultPrevented &&
            event.key === "Enter" &&
            (event.metaKey || event.ctrlKey) &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            if (!event.repeat) approve();
          }
        }}
      >
        {terminal ? (
          <div className="avrel-approval-card__resolved">
            <span
              className="avrel-approval-card__resolved-icon"
              data-state={state}
              aria-hidden="true"
            >
              <Icon
                name={
                  state === "approved"
                    ? "checkCircle"
                    : state === "denied"
                      ? "xCircle"
                      : "alertCircle"
                }
                size={18}
              />
            </span>
            <span className="avrel-approval-card__resolved-title">{title}</span>
            <code className="avrel-approval-card__tool-chip">{request.tool_name}</code>
            <span className="avrel-approval-card__resolved-status" data-state={state}>
              {BADGE[state].label}
            </span>
          </div>
        ) : (
          <>
            <div className="avrel-approval-card__header">
              <span className="avrel-approval-card__icon" aria-hidden="true">
                <Icon name="shield" size={20} />
              </span>
              <div className="avrel-approval-card__heading">
                <div className="avrel-approval-card__title-row">
                  <h3 className="avrel-panel-title">{title}</h3>
                  <code className="avrel-approval-card__tool-chip">{request.tool_name}</code>
                </div>
                {request.description ? (
                  <p id={`${id}-description`} className="avrel-approval-card__desc">
                    {request.description}
                  </p>
                ) : null}
              </div>
            </div>

            {draft ? (
              <ArgEditor
                args={request.args}
                editable={editable}
                draft={draft}
                onChange={(next) => {
                  setDraft(next);
                  setErrors({});
                  setValidationError(undefined);
                }}
                errors={errors}
                error={validationError}
                disabled={locked}
              />
            ) : (
              <div className="avrel-approval-card__args">
                <dl className="avrel-approval-card__kv">
                  {Object.entries(sentArgs ?? request.args).map(([key, val]) => {
                    const redacted = redactKeys?.some((k) => k.toLowerCase() === key.toLowerCase());
                    const formatted = redacted
                      ? "[REDACTED]"
                      : typeof val === "string"
                        ? val
                        : JSON.stringify(val);
                    return (
                      <div key={key} className="avrel-approval-card__kv-row">
                        <dt>{key}</dt>
                        <dd>{formatted}</dd>
                      </div>
                    );
                  })}
                </dl>
                <div className="avrel-approval-card__raw-wrap">
                  <button
                    type="button"
                    className="avrel-approval-card__raw-toggle"
                    aria-expanded={showRawJson}
                    onClick={() => setShowRawJson((prev) => !prev)}
                  >
                    <Icon
                      name="chevronRight"
                      size={13}
                      className="avrel-chevron"
                      data-open={showRawJson ? "true" : undefined}
                    />
                    <span>Raw JSON</span>
                  </button>
                  {showRawJson ? (
                    <div className="avrel-approval-card__raw-tree">
                      <JsonTree
                        value={sentArgs ?? request.args}
                        {...(redactKeys ? { redactKeys } : {})}
                        label="Approval arguments"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </>
        )}

        {!terminal && countdown.remaining !== null ? (
          <p className="avrel-panel-label" role="timer" aria-live="off">
            Expires in {formatCountdown(countdown.remaining)}
          </p>
        ) : null}
        {expired ? (
          <p className="avrel-panel-text" role="status">
            This approval request has expired.
          </p>
        ) : null}
        {!terminal && validationError && (!draft || draft.mode === "fields") ? (
          <ErrorBanner>{validationError}</ErrorBanner>
        ) : null}
        {!terminal && submission.error ? <ErrorBanner>{submission.error}</ErrorBanner> : null}

        {!terminal ? (
          <>
            {allowDenialReason && showDenyReason ? (
              <ReasonField
                value={reason}
                onChange={setReason}
                label="Denial reason (optional)"
                placeholder="Why are you denying this action?"
                disabled={locked}
              />
            ) : null}
            <div className="avrel-approval-card__footer" role="group" aria-label="Approval actions">
              <div className="avrel-approval-card__footer-left">
                {editable.length > 0 ? (
                  draft ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      aria-disabled={locked || undefined}
                      onClick={() => {
                        if (locked) return;
                        setDraft(null);
                        setErrors({});
                        setValidationError(undefined);
                      }}
                    >
                      Cancel editing
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      aria-disabled={locked || undefined}
                      onClick={() => {
                        if (!locked) setDraft(createArgDraft(request.args, editable));
                      }}
                    >
                      <Icon name="edit" size={14} />
                      <span>Edit arguments</span>
                    </Button>
                  )
                ) : null}
              </div>
              <div className="avrel-approval-card__footer-right">
                {showDenyReason ? (
                  <Button
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => {
                      setShowDenyReason(false);
                      setReason("");
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
                <Button
                  variant="default"
                  disabled={disabled}
                  aria-disabled={locked || undefined}
                  onClick={deny}
                >
                  Deny
                </Button>
                <Button
                  variant="primary"
                  disabled={disabled}
                  aria-disabled={locked || undefined}
                  aria-keyshortcuts="Meta+Enter Control+Enter"
                  onClick={approve}
                >
                  {busy ? <span className="avrel-spinner" aria-hidden="true" /> : null}
                  {draft ? "Approve with changes" : "Approve"}
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </section>
    </Gate>
  );
});

export { ArgEditor } from "./arg-editor.js";
