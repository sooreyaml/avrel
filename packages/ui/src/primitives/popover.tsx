"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";

import { themeAttributes, themeStyle, useAvrelTheme } from "../components/theme-provider/index.js";
import { cn } from "../lib/cn.js";
import { useAvrelPortalRoot } from "./portal.js";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export const PopoverContent = forwardRef<
  ElementRef<typeof PopoverPrimitive.Content>,
  ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(function PopoverContent({ className, style, align = "end", sideOffset = 6, ...props }, ref) {
  const theme = useAvrelTheme();
  const container = useAvrelPortalRoot();
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        {...props}
        ref={ref}
        data-avrel-component="popover"
        className={cn("avrel-popover", className)}
        style={{ ...themeStyle(theme.tokens), ...style }}
        {...themeAttributes(theme)}
      />
    </PopoverPrimitive.Portal>
  );
});
