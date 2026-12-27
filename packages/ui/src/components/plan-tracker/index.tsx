"use client";

import type { PlanStep } from "@avrel/protocol";
import { forwardRef, useId } from "react";

import { useControllableState } from "../../lib/hooks.js";
import type { AvrelElementProps } from "../../lib/interaction.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../primitives/collapsible.js";
import { panelClass } from "../../primitives/surface.js";

export type AvrelPlanStep = PlanStep;

export interface PlanTrackerProps extends AvrelElementProps {
  steps: readonly AvrelPlanStep[];
  title?: string;
  orientation?: "inline" | "rail";
  collapsible?: boolean;
  defaultOpen?: boolean;
  showProgressBar?: boolean;
}

const STEP: Record<AvrelPlanStep["status"], { label: string; icon: string }> = {
  pending: { label: "Pending", icon: "○" },
  active: { label: "In progress", icon: "●" },
  done: { label: "Completed", icon: "✓" },
  skipped: { label: "Skipped", icon: "–" },
  failed: { label: "Failed", icon: "!" },
};

/** Done and skipped steps are settled; skipped steps count toward overall progress. */
export function getPlanProgress(steps: readonly AvrelPlanStep[]) {
  const total = steps.length;
  const done = steps.filter((step) => step.status === "done").length;
  const skipped = steps.filter((step) => step.status === "skipped").length;
  const settled = done + skipped;
  return { total, done, skipped, settled, percent: total === 0 ? 0 : (settled / total) * 100 };
}

export const PlanTracker = forwardRef<HTMLElement, PlanTrackerProps>(function PlanTracker(
  {
    steps,
    title = "Plan",
    orientation = "inline",
    collapsible = false,
    defaultOpen = true,
    showProgressBar = true,
    className,
    ...rest
  },
  ref,
) {
  const id = useId();
  const [open, setOpen] = useControllableState<boolean>(undefined, defaultOpen);
  const progress = getPlanProgress(steps);
  const state =
    steps.length === 0
      ? "empty"
      : steps.some((step) => step.status === "failed")
        ? "failed"
        : progress.settled === progress.total
          ? "done"
          : steps.some((step) => step.status === "active") || progress.settled > 0
            ? "active"
            : "pending";
  const summary =
    `${progress.done} / ${progress.total} completed` +
    (progress.skipped > 0 ? `, ${progress.skipped} skipped` : "");

  const body = (
    <div className="avrel-panel-body" {...(collapsible ? { "data-disclosure": "" } : {})}>
      {showProgressBar ? (
        <div
          className="avrel-plan-tracker__progress"
          role="progressbar"
          aria-label={`${title} progress`}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, progress.total)}
          aria-valuenow={progress.settled}
          aria-valuetext={summary}
        >
          <div
            className="avrel-plan-tracker__progress-fill"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      ) : null}
      {steps.length === 0 ? (
        <p className="avrel-panel-text">No steps yet.</p>
      ) : (
        <ol className="avrel-plan-tracker__list" data-orientation={orientation}>
          {steps.map((step) => {
            const meta = STEP[step.status];
            return (
              <li
                key={step.id}
                className="avrel-plan-tracker__step"
                data-status={step.status}
                aria-current={step.status === "active" ? "step" : undefined}
              >
                <span className="avrel-plan-tracker__icon" aria-hidden="true">
                  {meta.icon}
                </span>
                <div className="avrel-plan-tracker__content">
                  <span className="avrel-plan-tracker__step-title">{step.title}</span>
                  <span className="avrel-plan-tracker__status">{meta.label}</span>
                  {step.detail ? (
                    <span className="avrel-plan-tracker__detail">{step.detail}</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  const heading = (
    <>
      <span id={id} className="avrel-panel-title">
        {title}
      </span>
      <span className="avrel-plan-tracker__summary">{summary}</span>
    </>
  );

  return (
    <section
      {...rest}
      ref={ref}
      aria-labelledby={rest["aria-labelledby"] ?? id}
      className={panelClass("plan-tracker", className)}
      data-avrel-component="plan-tracker"
      data-state={state}
      data-orientation={orientation}
    >
      {collapsible ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger className="avrel-panel-trigger">{heading}</CollapsibleTrigger>
          <CollapsibleContent>{body}</CollapsibleContent>
        </Collapsible>
      ) : (
        <>
          <div className="avrel-panel-header">{heading}</div>
          {body}
        </>
      )}
    </section>
  );
});
