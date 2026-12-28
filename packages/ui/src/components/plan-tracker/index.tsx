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
import { cn } from "../../lib/cn.js";
import { Icon, type IconName } from "../../primitives/icons.js";

export type AvrelPlanStep = PlanStep;

export interface PlanTrackerProps extends AvrelElementProps {
  steps: readonly AvrelPlanStep[];
  title?: string;
  orientation?: "inline" | "rail";
  collapsible?: boolean;
  defaultOpen?: boolean;
  showProgressBar?: boolean;
}

const STEP: Record<AvrelPlanStep["status"], { label: string; icon: IconName }> = {
  pending: { label: "Pending", icon: "circle" },
  active: { label: "In progress", icon: "circle" },
  done: { label: "Completed", icon: "checkCircle" },
  skipped: { label: "Skipped", icon: "circle" },
  failed: { label: "Failed", icon: "xCircle" },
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
                <span
                  className="avrel-plan-tracker__icon"
                  data-status={step.status}
                  aria-hidden="true"
                >
                  {step.status === "active" ? (
                    <span className="avrel-spinner" />
                  ) : (
                    <Icon name={meta.icon} size={16} />
                  )}
                </span>
                <div className="avrel-plan-tracker__content">
                  <span
                    className={cn(
                      "avrel-plan-tracker__step-title",
                      step.status === "active" && "avrel-shimmer",
                    )}
                  >
                    {step.title}
                  </span>
                  <span className="avrel-visually-hidden">{meta.label}</span>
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

  const circumference = 2 * Math.PI * 6;
  const dashOffset = circumference * (1 - progress.percent / 100);
  const heading = (
    <>
      {showProgressBar ? (
        <span
          className="avrel-plan-tracker__ring"
          role="progressbar"
          aria-label={`${title} progress`}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, progress.total)}
          aria-valuenow={progress.settled}
          aria-valuetext={summary}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle
              cx="8"
              cy="8"
              r="6"
              fill="none"
              stroke="var(--avrel-hairline-strong)"
              strokeWidth="2"
            />
            <circle
              cx="8"
              cy="8"
              r="6"
              fill="none"
              stroke="var(--avrel-fg)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 8 8)"
            />
          </svg>
        </span>
      ) : null}
      <span id={id} className="avrel-plan-tracker__title">
        {title}
      </span>
      <span className="avrel-plan-tracker__summary">
        {progress.total > 0 ? `${progress.done}/${progress.total}` : summary}
      </span>
      {collapsible ? (
        <Icon
          name="chevronRight"
          size={14}
          className="avrel-chevron"
          data-open={open ? "true" : undefined}
        />
      ) : null}
    </>
  );

  return (
    <section
      {...rest}
      ref={ref}
      aria-labelledby={rest["aria-labelledby"] ?? id}
      className={cn("avrel-plan-tracker", className)}
      data-avrel-component="plan-tracker"
      data-state={state}
      data-orientation={orientation}
    >
      {collapsible ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger className="avrel-plan-tracker__header-trigger">
            {heading}
          </CollapsibleTrigger>
          <CollapsibleContent>{body}</CollapsibleContent>
        </Collapsible>
      ) : (
        <>
          <div className="avrel-plan-tracker__header">{heading}</div>
          {body}
        </>
      )}
    </section>
  );
});
