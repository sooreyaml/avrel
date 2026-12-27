import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        "avrel-bg",
        "avrel-surface",
        "avrel-surface-elevated",
        "avrel-surface-subtle",
        "avrel-border",
        "avrel-border-strong",
        "avrel-ring",
        "avrel-fg",
        "avrel-fg-muted",
        "avrel-fg-subtle",
        "avrel-accent",
        "avrel-accent-fg",
        "avrel-accent-soft",
      ],
      radius: ["avrel-sm", "avrel-md", "avrel-lg"],
      shadow: ["avrel-sm", "avrel-md"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
