"use client";

import type { QuestionItem } from "@avrel/protocol";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import {
  put,
  useCountdown,
  useSubmission,
  type AvrelElementProps,
  type SubmissionOptions,
} from "../../lib/interaction.js";
import { Button, Input, Textarea } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import { Checkbox, RadioGroup, RadioGroupItem } from "../../primitives/selection.js";
import { decisionCardClass, ErrorBanner, StatusBadge } from "../../primitives/surface.js";
import { assignRef } from "../../lib/hooks.js";
import { Gate, type GateOptions } from "../../primitives/gate.js";

export interface AvrelQuestionRequest {
  id?: string;
  kind: "single" | "multi" | "stepped";
  title: string;
  description?: string | null;
  questions: readonly QuestionItem[];
  expires_at?: string | null;
}

export interface QuestionCardProps extends AvrelElementProps, SubmissionOptions, GateOptions {
  request: AvrelQuestionRequest;
  onSubmit: (answers: Record<string, unknown>) => Promise<void> | void;
  /** Answers supplied by the host when the request is already resolved. */
  answers?: Record<string, unknown> | null;
}

interface Answer {
  selected: string[];
  other: boolean;
  text: string;
}

const EMPTY_ANSWER: Answer = { selected: [], other: false, text: "" };
const OTHER = "__avrel_other__";

function kindOf(
  request: AvrelQuestionRequest,
  question: QuestionItem,
): "single" | "multi" | "text" {
  if (question.kind) return question.kind;
  if (request.kind === "multi") return "multi";
  if (request.kind === "stepped" && !question.options?.length) return "text";
  return "single";
}

function validate(kind: "single" | "multi" | "text", q: QuestionItem, a: Answer): string | null {
  if (kind === "text") {
    return q.required !== false && !a.text.trim() ? "Enter an answer to continue." : null;
  }
  if (a.other && !a.text.trim()) return "Enter your other answer.";
  if (q.required !== false && a.selected.length === 0 && !a.other) {
    return kind === "multi" ? "Select at least one option." : "Select an option.";
  }
  return null;
}

function toValue(kind: "single" | "multi" | "text", a: Answer): unknown {
  if (kind === "text") return a.text.trim();
  if (kind === "multi") {
    return [...a.selected, ...(a.other && a.text.trim() ? [a.text.trim()] : [])];
  }
  return a.other ? a.text.trim() : (a.selected[0] ?? "");
}

function display(q: QuestionItem, value: unknown): string {
  const label = (v: unknown): string => {
    const option = q.options?.find((item) => item.id === v);
    return option ? option.label : String(v);
  };
  if (value === undefined || value === null || value === "") return "No answer";
  if (Array.isArray(value)) return value.length ? value.map(label).join(", ") : "No answer";
  return label(value);
}

export const QuestionCard = forwardRef<HTMLElement, QuestionCardProps>(function QuestionCard(
  {
    request,
    onSubmit,
    answers,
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
  const questions = request.questions;
  const stepped = request.kind === "stepped";
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, Answer>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<Record<string, unknown> | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ index: number; stepOnly?: boolean } | null>(
    null,
  );
  const root = useRef<HTMLElement | null>(null);
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      root.current = node;
      assignRef(ref, node);
    },
    [ref],
  );
  const submission = useSubmission<"answered">({
    ...(submissionState !== undefined ? { submissionState } : {}),
    ...(error !== undefined ? { error } : {}),
    ...(disabled !== undefined ? { disabled } : {}),
  });
  const countdown = useCountdown(request.expires_at, !submission.done && !submission.submitting);
  const expired = !submission.done && !submission.submitting && countdown.expired;
  const locked = submission.locked || expired;
  const currentStep = Math.min(step, Math.max(0, questions.length - 1));

  useEffect(() => {
    if (!focusRequest) return;
    const container = root.current?.querySelector<HTMLElement>(
      `[data-question-index="${focusRequest.index}"]`,
    );
    if (!container) return;
    if (focusRequest.stepOnly) {
      container.querySelector<HTMLElement>("legend")?.focus();
    } else {
      container
        .querySelector<HTMLElement>(
          "button:not([disabled]), input:not([disabled]), textarea:not([disabled])",
        )
        ?.focus();
    }
  }, [focusRequest]);

  const get = (q: QuestionItem): Answer => values[q.id] ?? EMPTY_ANSWER;
  const update = (q: QuestionItem, next: Answer) => {
    setValues((current) => {
      const copy = { ...current };
      put(copy, q.id, next);
      return copy;
    });
    setErrors((current) => {
      if (!current[q.id]) return current;
      const copy = { ...current };
      delete copy[q.id];
      return copy;
    });
  };

  const check = (indices: number[]): boolean => {
    const next: Record<string, string> = {};
    let first = -1;
    for (const index of indices) {
      const q = questions[index];
      if (!q) continue;
      const message = validate(kindOf(request, q), q, get(q));
      if (message) {
        put(next, q.id, message);
        if (first < 0) first = index;
      }
    }
    setErrors(next);
    if (first >= 0) {
      if (stepped) setStep(first);
      setFocusRequest({ index: first });
      return false;
    }
    return true;
  };

  const goNext = () => {
    if (locked || !check([currentStep])) return;
    const next = Math.min(questions.length - 1, currentStep + 1);
    setStep(next);
    setFocusRequest({ index: next, stepOnly: true });
  };

  const goBack = () => {
    if (locked) return;
    const previous = Math.max(0, currentStep - 1);
    setErrors({});
    setStep(previous);
    setFocusRequest({ index: previous, stepOnly: true });
  };

  const submit = () => {
    if (locked || submission.lock.current || questions.length === 0) return;
    if (countdown.isExpiredNow()) return;
    if (stepped && currentStep < questions.length - 1) {
      goNext();
      return;
    }
    if (!check(questions.map((_, index) => index))) return;
    const result: Record<string, unknown> = {};
    for (const q of questions) {
      const a = get(q);
      const kind = kindOf(request, q);
      const empty = kind === "text" ? !a.text.trim() : a.selected.length === 0 && !a.other;
      if (empty && q.required === false) continue;
      put(result, q.id, toValue(kind, a));
    }
    void submission.submit("answered", async () => {
      await onSubmit(result);
      setSubmitted(result);
    });
  };

  const done = submission.done;
  const state = done
    ? "answered"
    : expired
      ? "expired"
      : submission.submitting
        ? "submitting"
        : submission.error
          ? "error"
          : Object.keys(errors).length > 0
            ? "validating"
            : "active-step";

  const summary = answers ?? submitted ?? {};

  return (
    <Gate presentation={presentation} open={open} onOpenChange={onOpenChange} title={request.title}>
      <section
        {...rest}
        ref={setRef}
        aria-label={rest["aria-label"] ?? request.title}
        aria-busy={submission.submitting || undefined}
        className={decisionCardClass("question-card", className)}
        data-avrel-component="question-card"
        data-state={state}
      >
        <div className="avrel-panel-header">
          <h3 className="avrel-panel-title">{request.title}</h3>
          {done ? (
            <StatusBadge tone="success">Answered</StatusBadge>
          ) : expired ? (
            <StatusBadge>Expired</StatusBadge>
          ) : submission.submitting ? (
            <StatusBadge tone="running" pulse>
              Submitting
            </StatusBadge>
          ) : null}
        </div>
        {request.description && !done ? (
          <p className="avrel-panel-text">{request.description}</p>
        ) : null}

        {done ? (
          <dl className="avrel-panel-summary">
            {questions.map((q) => (
              <div className="avrel-question-card__answer" key={q.id}>
                <dt>{q.prompt}</dt>
                <dd>{display(q, summary[q.id])}</dd>
              </div>
            ))}
          </dl>
        ) : expired ? (
          <p className="avrel-panel-text" role="status">
            This question has expired.
          </p>
        ) : questions.length === 0 ? (
          <p className="avrel-panel-text">No questions to answer.</p>
        ) : (
          <form
            className="avrel-panel-body"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {stepped ? (
              <div className="avrel-question-card__progress">
                <span role="status" aria-live="polite">
                  Step {currentStep + 1} of {questions.length}
                </span>
                <div className="avrel-question-card__progress-track" aria-hidden="true">
                  <div
                    className="avrel-question-card__progress-fill"
                    style={{ width: `${((currentStep + 1) / questions.length) * 100}%` }}
                  />
                </div>
              </div>
            ) : null}

            {questions.map((q, index) => {
              if (stepped && index !== currentStep) return null;
              const kind = kindOf(request, q);
              const a = get(q);
              const qid = `${id}-q${index}`;
              const message = errors[q.id];
              const describedBy = message ? `${qid}-error` : undefined;
              const otherId = `${qid}-other`;
              const options = q.options ?? [];
              // Use a value that cannot collide with an agent-provided option id.
              let otherValue = OTHER;
              while (options.some((option) => option.id === otherValue)) otherValue += "_";

              const moveCheckboxFocus = (event: KeyboardEvent<HTMLDivElement>) => {
                if (
                  !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                const boxes = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    '[role="checkbox"]:not([disabled])',
                  ),
                );
                const current = boxes.indexOf(document.activeElement as HTMLElement);
                if (current < 0) return;
                event.preventDefault();
                let next = current;
                if (event.key === "Home") next = 0;
                else if (event.key === "End") next = boxes.length - 1;
                else if (event.key === "ArrowDown" || event.key === "ArrowRight")
                  next = (current + 1) % boxes.length;
                else next = (current - 1 + boxes.length) % boxes.length;
                boxes[next]?.focus();
              };

              return (
                <fieldset
                  key={q.id}
                  className="avrel-question-card__question"
                  data-question-index={index}
                  disabled={locked}
                  aria-describedby={describedBy}
                >
                  <legend
                    id={`${qid}-legend`}
                    className="avrel-question-card__prompt"
                    tabIndex={-1}
                  >
                    {q.prompt}
                    {q.required === false ? (
                      <span className="avrel-question-card__optional"> (optional)</span>
                    ) : null}
                  </legend>

                  {kind === "text" ? (
                    <Textarea
                      aria-labelledby={`${qid}-legend`}
                      aria-invalid={Boolean(message)}
                      aria-describedby={describedBy}
                      aria-required={q.required !== false}
                      rows={3}
                      value={a.text}
                      disabled={locked}
                      onChange={(event) => update(q, { ...a, text: event.target.value })}
                    />
                  ) : kind === "single" ? (
                    <RadioGroup
                      aria-labelledby={`${qid}-legend`}
                      aria-invalid={Boolean(message)}
                      aria-describedby={describedBy}
                      aria-required={q.required !== false}
                      disabled={locked}
                      value={a.other ? otherValue : (a.selected[0] ?? "")}
                      onValueChange={(value) =>
                        update(q, {
                          selected: value === otherValue ? [] : [value],
                          other: value === otherValue,
                          text: a.text,
                        })
                      }
                    >
                      {options.map((option, optionIndex) => {
                        const oid = `${qid}-o${optionIndex}`;
                        const checked = !a.other && a.selected.includes(option.id);
                        return (
                          <div
                            className="avrel-question-card__option"
                            key={option.id}
                            data-selected={checked}
                          >
                            <span className="avrel-question-card__keyhint" aria-hidden="true">
                              {optionIndex + 1}
                            </span>
                            <RadioGroupItem
                              id={oid}
                              value={option.id}
                              className="avrel-question-card__control"
                            />
                            <label className="avrel-question-card__option-label" htmlFor={oid}>
                              <span className="avrel-question-card__option-title">
                                {option.label}
                              </span>
                              {option.description ? (
                                <span className="avrel-question-card__option-desc">
                                  {option.description}
                                </span>
                              ) : null}
                            </label>
                            {checked ? (
                              <span className="avrel-question-card__check" aria-hidden="true">
                                <Icon name="checkCircle" size={20} weight="fill" />
                              </span>
                            ) : (
                              <span className="avrel-question-card__indicator" aria-hidden="true" />
                            )}
                          </div>
                        );
                      })}
                      {q.allow_other ? (
                        <div className="avrel-choice" data-selected={a.other}>
                          <RadioGroupItem id={otherId} value={otherValue} />
                          <label className="avrel-choice__label" htmlFor={otherId}>
                            Other
                          </label>
                        </div>
                      ) : null}
                    </RadioGroup>
                  ) : (
                    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                    <div
                      className="avrel-question-card__choices"
                      role="group"
                      aria-labelledby={`${qid}-legend`}
                      onKeyDown={moveCheckboxFocus}
                    >
                      {options.map((option, optionIndex) => {
                        const oid = `${qid}-o${optionIndex}`;
                        const checked = a.selected.includes(option.id);
                        return (
                          <div className="avrel-choice" key={option.id} data-selected={checked}>
                            <Checkbox
                              id={oid}
                              checked={checked}
                              disabled={locked}
                              onCheckedChange={(value) =>
                                update(q, {
                                  ...a,
                                  selected:
                                    value === true
                                      ? [...a.selected, option.id]
                                      : a.selected.filter((item) => item !== option.id),
                                })
                              }
                            />
                            <label className="avrel-choice__label" htmlFor={oid}>
                              {option.label}
                              {option.description ? (
                                <span className="avrel-choice__description">
                                  {option.description}
                                </span>
                              ) : null}
                            </label>
                          </div>
                        );
                      })}
                      {q.allow_other ? (
                        <div className="avrel-choice" data-selected={a.other}>
                          <Checkbox
                            id={otherId}
                            checked={a.other}
                            disabled={locked}
                            onCheckedChange={(value) => update(q, { ...a, other: value === true })}
                          />
                          <label className="avrel-choice__label" htmlFor={otherId}>
                            Other
                          </label>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {kind !== "text" && a.other ? (
                    <div className="avrel-form-field">
                      <label className="avrel-form-field__label" htmlFor={`${qid}-other-text`}>
                        Other answer
                      </label>
                      <Input
                        id={`${qid}-other-text`}
                        value={a.text}
                        disabled={locked}
                        aria-invalid={Boolean(message)}
                        aria-describedby={describedBy}
                        onChange={(event) => update(q, { ...a, text: event.target.value })}
                      />
                    </div>
                  ) : null}
                  {message ? (
                    <p id={`${qid}-error`} className="avrel-form-field__error" role="alert">
                      {message}
                    </p>
                  ) : null}
                </fieldset>
              );
            })}

            {submission.error ? <ErrorBanner>{submission.error}</ErrorBanner> : null}
            <div className="avrel-panel-actions" data-align="end">
              {stepped && currentStep > 0 ? (
                <Button variant="ghost" disabled={locked} onClick={goBack}>
                  Back
                </Button>
              ) : null}
              {stepped && currentStep < questions.length - 1 ? (
                <Button key="next" variant="primary" disabled={locked} onClick={goNext}>
                  Next
                </Button>
              ) : (
                <Button
                  key="submit"
                  type="submit"
                  variant={
                    questions.some((q) => {
                      const answer = get(q);
                      return q.required !== false && validate(kindOf(request, q), q, answer);
                    })
                      ? "default"
                      : "primary"
                  }
                  disabled={disabled}
                  aria-disabled={locked || undefined}
                >
                  {submission.submitting ? (
                    <span className="avrel-spinner" aria-hidden="true" />
                  ) : null}
                  Submit
                </Button>
              )}
            </div>
          </form>
        )}
      </section>
    </Gate>
  );
});
