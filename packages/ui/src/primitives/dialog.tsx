"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  forwardRef,
  useCallback,
  useRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
  type ElementRef,
} from "react";

import { themeAttributes, themeStyle, useAvrelTheme } from "../components/theme-provider/index.js";
import { cn } from "../lib/cn.js";
import { assignRef } from "../lib/hooks.js";
import { Icon } from "./icons.js";
import { useAvrelPortalRoot, useVisualViewport } from "./portal.js";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export interface DialogContentProps extends ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  variant?: "center" | "drawer" | "citation" | "artifact";
  closeLabel?: string;
  hideClose?: boolean;
}

export const DialogContent = forwardRef<
  ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(function DialogContent(
  {
    className,
    children,
    variant = "center",
    closeLabel = "Close",
    hideClose = false,
    style,
    ...props
  },
  ref,
) {
  const theme = useAvrelTheme();
  const container = useAvrelPortalRoot();
  return (
    <DialogPrimitive.Portal container={container}>
      <DialogOverlaySurface variant={variant}>
        <DialogSurface
          {...props}
          ref={ref}
          variant={variant}
          closeLabel={closeLabel}
          hideClose={hideClose}
          className={className}
          style={{ ...themeStyle(theme.tokens), ...style }}
          {...themeAttributes(theme)}
        >
          {children}
        </DialogSurface>
      </DialogOverlaySurface>
    </DialogPrimitive.Portal>
  );
});

function DialogOverlaySurface({
  variant,
  children,
}: {
  variant: "center" | "drawer" | "citation" | "artifact";
  children: ReactNode;
}) {
  return (
    <>
      <DialogPrimitive.Overlay className="avrel-dialog__overlay" data-variant={variant} />
      {children}
    </>
  );
}

const DialogSurface = forwardRef<ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  function DialogSurface(
    { className, children, variant = "center", closeLabel = "Close", hideClose = false, ...props },
    forwardedRef,
  ) {
    const local = useRef<HTMLDivElement | null>(null);
    useVisualViewport(local);
    const setRef = useCallback(
      (node: HTMLDivElement | null) => {
        local.current = node;
        assignRef(forwardedRef, node);
      },
      [forwardedRef],
    );
    return (
      <DialogPrimitive.Content
        {...props}
        ref={setRef}
        data-avrel-component={
          ((props as Record<string, unknown>)["data-avrel-component"] as string | undefined) ??
          "dialog"
        }
        data-variant={variant}
        className={cn("avrel-dialog", className)}
      >
        {children}
        {hideClose ? null : (
          <DialogPrimitive.Close
            className="avrel-button avrel-dialog__close"
            data-variant="ghost"
            data-size="icon"
            aria-label={closeLabel}
          >
            <Icon name="close" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    );
  },
);

export const DialogTitle = forwardRef<
  ElementRef<typeof DialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(function DialogTitle({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Title {...props} ref={ref} className={cn("avrel-dialog__title", className)} />
  );
});

export const DialogDescription = forwardRef<
  ElementRef<typeof DialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function DialogDescription({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Description
      {...props}
      ref={ref}
      className={cn("avrel-dialog__description", className)}
    />
  );
});
