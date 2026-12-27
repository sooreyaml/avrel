"use client";

import { useEffect, useRef, type ReactElement, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog.js";

export type GatePresentation = "inline" | "modal";

/** Optional modal presentation for human-in-the-loop gates. Inline is the default. */
export function Gate({
  presentation = "inline",
  open = true,
  onOpenChange,
  title,
  children,
}: {
  presentation?: GatePresentation | undefined;
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  title: string;
  children: ReactNode;
}): ReactElement | null {
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (presentation === "modal" && open && !previous.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) previous.current = active;
    }
  }, [presentation, open]);
  if (presentation !== "modal") return <>{children}</>;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !onOpenChange) return;
        onOpenChange?.(next);
      }}
    >
      <DialogContent
        className="avrel-gate"
        hideClose={!onOpenChange}
        onEscapeKeyDown={(event) => {
          if (!onOpenChange) event.preventDefault();
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          if (previous.current?.isConnected) {
            event.preventDefault();
            previous.current.focus();
          }
          previous.current = null;
        }}
      >
        <DialogTitle className="avrel-visually-hidden">{title}</DialogTitle>
        <DialogDescription className="avrel-visually-hidden">
          The agent is waiting for your response.
        </DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export interface GateOptions {
  /** Render inline in the conversation (default) or as a modal body portal. */
  presentation?: GatePresentation;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
