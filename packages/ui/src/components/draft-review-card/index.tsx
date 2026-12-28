"use client";

import type { DraftPayload } from "@avrel/protocol";
import { forwardRef, useId, useState } from "react";

import {
  useCountdown,
  useSubmission,
  type AvrelElementProps,
  type SubmissionOptions,
} from "../../lib/interaction.js";
import { LazyDiff } from "./lazy-diff.js";
import { Button, Input, Textarea } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import {
  decisionCardClass,
  ErrorBanner,
  ReasonField,
  StatusBadge,
  type StatusTone,
} from "../../primitives/surface.js";
import { Gate, type GateOptions } from "../../primitives/gate.js";

export interface AvrelDraftPayload extends DraftPayload {
  channel?: string;
  recipient?: string;
}

export type DraftDecision = "accepted" | "rejected" | "expired" | "resolved";

export interface DraftReviewCardProps extends AvrelElementProps, SubmissionOptions, GateOptions {
  draft: AvrelDraftPayload;
  onAccept: (editedContent?: string, editedDraft?: AvrelDraftPayload) => void | Promise<void>;
  onReject: (reason?: string) => void | Promise<void>;
  onEdit?: (draft: AvrelDraftPayload) => void;
  editable?: boolean;
  title?: string;
  decision?: DraftDecision;
  expiresAt?: string | null;
}

type DraftState =
  | "review"
  | "inline-edit"
  | "submitting"
  | "accepted"
  | "rejected"
  | "expired"
  | "resolved"
  | "error";

const BADGE: Record<DraftState, { label: string; tone: StatusTone }> = {
  review: { label: "Needs review", tone: "warn" },
  "inline-edit": { label: "Editing", tone: "running" },
  submitting: { label: "Submitting", tone: "running" },
  accepted: { label: "Accepted", tone: "success" },
  rejected: { label: "Rejected", tone: "error" },
  expired: { label: "Expired", tone: "neutral" },
  resolved: { label: "Resolved", tone: "neutral" },
  error: { label: "Submission failed", tone: "error" },
};

const KIND_TITLE: Record<AvrelDraftPayload["kind"], string> = {
  email: "Review email",
  message: "Review message",
  code_diff: "Review code changes",
};

export const DraftReviewCard = forwardRef<HTMLElement, DraftReviewCardProps>(
  function DraftReviewCard(
    {
      draft,
      onAccept,
      onReject,
      onEdit,
      editable = true,
      title,
      decision,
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
    const [editing, setEditing] = useState(false);
    const [current, setCurrent] = useState<AvrelDraftPayload>(draft);
    const [recipients, setRecipients] = useState((draft.recipients ?? []).join(", "));
    const [reason, setReason] = useState("");
    const [showRejectReason, setShowRejectReason] = useState(false);
    const [rejectedReason, setRejectedReason] = useState("");
    const [validation, setValidation] = useState<string | null>(null);
    const submission = useSubmission<"accepted" | "rejected">({
      ...(submissionState !== undefined ? { submissionState } : {}),
      ...(error !== undefined ? { error } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
    });

    // Follow upstream changes only while the user is not editing.
    const [previousDraft, setPreviousDraft] = useState(draft);
    if (previousDraft !== draft) {
      setPreviousDraft(draft);
      if (!editing) {
        setCurrent(draft);
        setRecipients((draft.recipients ?? []).join(", "));
      }
    }

    const finalDecision: DraftDecision | null =
      decision ?? (submission.done ? (submission.action ?? "resolved") : null);
    const countdown = useCountdown(expiresAt, !finalDecision && !submission.submitting);
    const expired = !finalDecision && !submission.submitting && countdown.expired;
    const terminal = Boolean(finalDecision) || expired;
    const locked = submission.locked || terminal;

    const state: DraftState =
      finalDecision ??
      (submission.submitting
        ? "submitting"
        : expired
          ? "expired"
          : submission.error
            ? "error"
            : editing
              ? "inline-edit"
              : "review");

    const change = (patch: Partial<AvrelDraftPayload>) => {
      const next = { ...current, ...patch };
      setCurrent(next);
      setValidation(null);
      onEdit?.(next);
    };

    const accept = () => {
      if (locked || submission.lock.current || countdown.isExpiredNow()) return;
      if (!current.content.trim()) {
        setValidation("The draft content cannot be empty.");
        return;
      }
      const next: AvrelDraftPayload = { ...current };
      if (current.kind === "email") {
        next.recipients = recipients
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      }
      const changed =
        JSON.stringify(next) !==
        JSON.stringify({
          ...draft,
          ...(draft.kind === "email" ? { recipients: draft.recipients ?? [] } : {}),
        });
      void submission.submit("accepted", () =>
        changed ? onAccept(next.content, next) : onAccept(),
      );
    };

    const reject = () => {
      if (locked || submission.lock.current || countdown.isExpiredNow()) return;
      if (!showRejectReason) {
        setShowRejectReason(true);
        return;
      }
      const trimmed = reason.trim();
      void submission.submit("rejected", async () => {
        if (trimmed) await onReject(trimmed);
        else await onReject();
        setRejectedReason(trimmed);
      });
    };

    const heading = title ?? KIND_TITLE[current.kind];
    const shown = editing || !terminal || finalDecision === "accepted" ? current : draft;

    const field = (
      name: string,
      label: string,
      value: string,
      onChange: (value: string) => void,
    ) => (
      <div className="avrel-form-field">
        <label className="avrel-form-field__label" htmlFor={`${id}-${name}`}>
          {label}
        </label>
        <Input
          id={`${id}-${name}`}
          value={value}
          disabled={locked}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    );

    return (
      <Gate presentation={presentation} open={open} onOpenChange={onOpenChange} title={heading}>
        <section
          {...rest}
          ref={ref}
          aria-label={rest["aria-label"] ?? heading}
          aria-busy={submission.submitting || undefined}
          className={decisionCardClass("draft-review-card", className)}
          data-avrel-component="draft-review-card"
          data-state={state}
          data-kind={current.kind}
        >
          <div className="avrel-draft-review-card__header">
            <span className="avrel-draft-review-card__icon" aria-hidden="true">
              <Icon
                name={
                  current.kind === "email" ? "mail" : current.kind === "code_diff" ? "code" : "file"
                }
                size={18}
              />
            </span>
            <h3 className="avrel-panel-title">{heading}</h3>
            <StatusBadge tone={BADGE[state].tone} pulse={submission.submitting}>
              {BADGE[state].label}
            </StatusBadge>
          </div>

          {editing && !terminal ? (
            <div className="avrel-panel-body">
              {current.kind === "email" ? (
                <>
                  {field("to", "To", recipients, (value) => {
                    setRecipients(value);
                    change({
                      recipients: value
                        .split(",")
                        .map((item) => item.trim())
                        .filter(Boolean),
                    });
                  })}
                  {field("subject", "Subject", current.subject ?? "", (subject) =>
                    change({ subject }),
                  )}
                </>
              ) : current.kind === "message" ? (
                <>
                  {field("channel", "Channel", current.channel ?? "", (channel) =>
                    change({ channel }),
                  )}
                  {field(
                    "recipient",
                    "Recipient",
                    current.recipient ?? (current.recipients ?? []).join(", "),
                    (recipient) => change({ recipient }),
                  )}
                </>
              ) : null}
              <div className="avrel-form-field">
                <label className="avrel-form-field__label" htmlFor={`${id}-content`}>
                  {current.kind === "code_diff" ? "Unified diff" : "Body"}
                </label>
                <Textarea
                  id={`${id}-content`}
                  className={
                    current.kind === "code_diff" ? "avrel-draft-review-card__code" : undefined
                  }
                  rows={current.kind === "code_diff" ? 10 : 6}
                  value={current.content}
                  disabled={locked}
                  aria-invalid={Boolean(validation)}
                  aria-describedby={validation ? `${id}-validation` : undefined}
                  onChange={(event) => change({ content: event.target.value })}
                />
              </div>
            </div>
          ) : (
            <div className="avrel-panel-body">
              {shown.kind === "email" ? (
                <dl className="avrel-panel-summary">
                  <dt>To</dt>
                  <dd>
                    {shown.recipients?.length ? shown.recipients.join(", ") : "No recipients"}
                  </dd>
                  <dt>Subject</dt>
                  <dd>{shown.subject || "No subject"}</dd>
                </dl>
              ) : shown.kind === "message" ? (
                <dl className="avrel-panel-summary">
                  <dt>Channel</dt>
                  <dd>{shown.channel || "Not specified"}</dd>
                  <dt>Recipient</dt>
                  <dd>
                    {shown.recipient ||
                      (shown.recipients?.length ? shown.recipients.join(", ") : "Not specified")}
                  </dd>
                </dl>
              ) : shown.filename && shown.kind !== "code_diff" ? (
                <p className="avrel-panel-label">
                  <code>{shown.filename}</code>
                </p>
              ) : null}
              {shown.kind === "code_diff" ? (
                <LazyDiff
                  content={shown.content}
                  label={shown.filename ? `Diff for ${shown.filename}` : "Unified diff"}
                  {...(shown.filename ? { filename: shown.filename } : {})}
                />
              ) : (
                <div className="avrel-draft-review-card__body">{shown.content}</div>
              )}
            </div>
          )}

          {validation && !terminal ? (
            <p id={`${id}-validation`} className="avrel-form-field__error" role="alert">
              {validation}
            </p>
          ) : null}
          {submission.error && !terminal ? <ErrorBanner>{submission.error}</ErrorBanner> : null}
          {expired ? (
            <p className="avrel-panel-text" role="status">
              This draft review has expired.
            </p>
          ) : null}
          {finalDecision === "rejected" && rejectedReason ? (
            <p className="avrel-panel-text">Reason: {rejectedReason}</p>
          ) : null}

          {!terminal ? (
            <>
              {showRejectReason ? (
                <ReasonField
                  value={reason}
                  onChange={setReason}
                  label="Rejection reason (optional)"
                  placeholder="What should change?"
                  disabled={locked}
                />
              ) : null}
              <div className="avrel-panel-actions" data-align="end">
                {editable ? (
                  editing ? (
                    <Button
                      variant="ghost"
                      disabled={locked}
                      onClick={() => {
                        setCurrent(draft);
                        setRecipients((draft.recipients ?? []).join(", "));
                        setEditing(false);
                        setValidation(null);
                        onEdit?.(draft);
                      }}
                    >
                      Cancel
                    </Button>
                  ) : (
                    <Button variant="ghost" disabled={locked} onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  )
                ) : null}
                {showRejectReason ? (
                  <Button
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => {
                      setShowRejectReason(false);
                      setReason("");
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
                <Button
                  variant={showRejectReason ? "danger" : "default"}
                  disabled={disabled}
                  aria-disabled={locked || undefined}
                  onClick={reject}
                >
                  Reject
                </Button>
                <Button
                  variant={showRejectReason ? "default" : "primary"}
                  disabled={disabled}
                  aria-disabled={locked || undefined}
                  onClick={accept}
                >
                  {submission.submitting ? (
                    <span className="avrel-spinner" aria-hidden="true" />
                  ) : null}
                  Accept
                </Button>
              </div>
            </>
          ) : null}
        </section>
      </Gate>
    );
  },
);

export { LazyDiff } from "./lazy-diff.js";
