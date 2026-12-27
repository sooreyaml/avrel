"use client";

import { useCallback, useEffect, useRef, useState, type HTMLAttributes } from "react";

export type AvrelElementProps = Omit<
  HTMLAttributes<HTMLElement>,
  "children" | "title" | "content" | "defaultValue" | "onSubmit"
>;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function put<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/** Elapsed time for an active process. The final value is retained when it stops. */
export function useElapsed(active: boolean, startedAt?: string | null): number {
  const [elapsed, setElapsed] = useState(0);
  const wasActive = useRef(active);
  useEffect(() => {
    if (!active) {
      wasActive.current = false;
      return;
    }
    const parsed = startedAt ? Date.parse(startedAt) : NaN;
    const start = Number.isFinite(parsed) ? parsed : Date.now();
    wasActive.current = true;
    const tick = () => setElapsed(Math.max(0, Date.now() - start));
    const timer = setInterval(tick, 100);
    return () => {
      clearInterval(timer);
      if (wasActive.current) tick();
    };
  }, [active, startedAt]);
  return elapsed;
}

export function useCopy(): {
  copyState: "idle" | "copied" | "error";
  copy: (text: string) => Promise<void>;
} {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const request = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);
  const copy = useCallback(async (text: string) => {
    const id = ++request.current;
    let next: "copied" | "error" = "copied";
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
    } catch {
      next = "error";
    }
    if (!mounted.current || id !== request.current) return;
    setCopyState(next);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), 2000);
  }, []);
  return { copyState, copy };
}

export type SubmissionState = "idle" | "submitting" | "resolved" | "error";

export interface SubmissionOptions {
  submissionState?: SubmissionState;
  error?: string | null;
  disabled?: boolean;
}

/** Synchronous lock prevents duplicate submissions before React re-renders. */
export function useSubmission<T extends string>(options: SubmissionOptions) {
  const lock = useRef(false);
  const mounted = useRef(true);
  const [phase, setPhase] = useState<"idle" | "submitting" | "done" | "error">("idle");
  const [action, setAction] = useState<T | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const externalSubmitting = options.submissionState === "submitting";
  const externalResolved = options.submissionState === "resolved";
  const submitting = phase === "submitting" || externalSubmitting;
  const done = phase === "done" || externalResolved;
  const locked = submitting || done || Boolean(options.disabled);
  const error =
    options.error ||
    (phase === "error" ? localError : null) ||
    (options.submissionState === "error" ? "Unable to submit your response. Try again." : null);

  const latest = useRef({ locked });
  useEffect(() => {
    latest.current = { locked };
  }, [locked]);

  const submit = async (kind: T, callback: () => void | Promise<void>): Promise<boolean> => {
    if (lock.current || latest.current.locked) return false;
    lock.current = true;
    setAction(kind);
    setLocalError(null);
    setPhase("submitting");
    try {
      await callback();
      if (mounted.current) setPhase("done");
      return true;
    } catch (cause) {
      lock.current = false;
      if (mounted.current) {
        setAction(null);
        setLocalError(
          cause instanceof Error && cause.message
            ? cause.message
            : "Unable to submit your response. Try again.",
        );
        setPhase("error");
      }
      return false;
    }
  };

  return { submitting, done, locked, error, action, submit, lock };
}

/** Remaining time until an ISO timestamp; null when no valid expiry is supplied. */
export function useCountdown(expiresAt?: string | null, enabled = true) {
  const parsed = expiresAt ? Date.parse(expiresAt) : NaN;
  const valid = Number.isFinite(parsed);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!valid || !enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= parsed && timer !== undefined) clearInterval(timer);
    };
    tick();
    if (Date.now() < parsed) timer = setInterval(tick, 250);
    return () => {
      if (timer !== undefined) clearInterval(timer);
    };
  }, [parsed, valid, enabled]);
  const remaining = valid && now !== null ? Math.max(0, parsed - now) : null;
  return {
    remaining,
    expired: remaining !== null && remaining <= 0,
    isExpiredNow: () => valid && Date.now() >= parsed,
  };
}

export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
}

/** Only absolute http(s) URLs are safe external citation links. */
export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  for (const char of trimmed) {
    const code = char.charCodeAt(0);
    if (code <= 32 || code === 127 || char === "\\") return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}
