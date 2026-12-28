"use client";

import { forwardRef, useEffect, useRef, useState } from "react";

import { cn } from "../../lib/cn.js";
import { useElapsed, type AvrelElementProps } from "../../lib/interaction.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../primitives/collapsible.js";
import { Icon } from "../../primitives/icons.js";

export interface ReasoningBlockProps extends AvrelElementProps {
  content: string;
  isThinking?: boolean;
  durationMs?: number | null;
  /** Optional tool count to format compact "Used N tools · Xs" summary rows. */
  toolCount?: number;
  /** Optional custom summary label override. */
  summary?: string;
  defaultOpen?: boolean;
  autoCollapseOnComplete?: boolean;
  /** External signal that the answer or a tool call has started. */
  collapseSignal?: boolean;
  title?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export const ReasoningBlock = forwardRef<HTMLElement, ReasoningBlockProps>(function ReasoningBlock(
  {
    content,
    isThinking = false,
    durationMs,
    toolCount,
    summary,
    defaultOpen,
    autoCollapseOnComplete = true,
    collapseSignal = false,
    title = "Reasoning",
    open: controlledOpen,
    onOpenChange,
    className,
    ...rest
  },
  ref,
) {
  const complete = !isThinking || collapseSignal;
  const [internalOpen, setInternalOpen] = useState(
    () => defaultOpen ?? !(complete && autoCollapseOnComplete),
  );
  const manual = useRef(false);
  const previous = useRef({ complete, isThinking });
  const elapsed = useElapsed(isThinking && !collapseSignal);
  const open = controlledOpen ?? internalOpen;

  const notify = useRef(onOpenChange);
  useEffect(() => {
    notify.current = onOpenChange;
  }, [onOpenChange]);

  useEffect(() => {
    const before = previous.current;
    previous.current = { complete, isThinking };
    if (manual.current || controlledOpen !== undefined) return;
    if (complete && !before.complete && autoCollapseOnComplete) {
      setInternalOpen(false);
      notify.current?.(false);
    } else if (!complete && before.complete && isThinking) {
      setInternalOpen(true);
      notify.current?.(true);
    }
  }, [complete, isThinking, autoCollapseOnComplete, controlledOpen]);

  const duration = durationMs ?? elapsed;
  const seconds = (Math.max(0, Number.isFinite(duration) ? duration : 0) / 1000).toFixed(1);
  const thinking = isThinking && !collapseSignal;
  const label = summary
    ? summary
    : thinking
      ? `Thinking… ${seconds}s`
      : toolCount && toolCount > 0
        ? `Used ${toolCount} ${toolCount === 1 ? "tool" : "tools"} · ${seconds}s`
        : durationMs == null && elapsed === 0
          ? "Thought process"
          : `Thought for ${seconds}s`;
  const state = thinking ? "thinking" : open ? "expanded" : "collapsed";

  return (
    <section
      {...rest}
      ref={ref}
      aria-label={rest["aria-label"] ?? title}
      className={cn("avrel-reasoning-block", className)}
      data-avrel-component="reasoning-block"
      data-state={state}
    >
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          manual.current = true;
          if (controlledOpen === undefined) setInternalOpen(next);
          onOpenChange?.(next);
        }}
      >
        <CollapsibleTrigger className="avrel-reasoning-block__trigger">
          <Icon name="sparkles" size={15} className="avrel-reasoning-block__icon" />
          <span className="avrel-visually-hidden">{title}: </span>
          <span className={cn("avrel-reasoning-block__summary", thinking && "avrel-shimmer")}>
            {label}
          </span>
          <Icon
            name="chevronRight"
            size={14}
            className="avrel-chevron"
            data-open={open ? "true" : undefined}
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="avrel-reasoning-block__content" data-disclosure="">
          {content ? content : thinking ? "Waiting for reasoning…" : "No reasoning recorded."}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
});
