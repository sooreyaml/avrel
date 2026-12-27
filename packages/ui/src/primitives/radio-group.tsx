"use client";

import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";

import { cn } from "../lib/cn.js";

export const RadioGroup = forwardRef<
  ElementRef<typeof RadioGroupPrimitive.Root>,
  ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>
>(function RadioGroup({ className, ...props }, ref) {
  return (
    <RadioGroupPrimitive.Root
      {...props}
      ref={ref}
      data-avrel-component="radio-group"
      className={cn("avrel-radio-group", className)}
    />
  );
});

export const RadioGroupItem = forwardRef<
  ElementRef<typeof RadioGroupPrimitive.Item>,
  ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(function RadioGroupItem({ className, ...props }, ref) {
  return (
    <RadioGroupPrimitive.Item
      {...props}
      ref={ref}
      data-avrel-component="radio-group-item"
      className={cn("avrel-radio", className)}
    >
      <RadioGroupPrimitive.Indicator className="avrel-radio__indicator" />
    </RadioGroupPrimitive.Item>
  );
});
