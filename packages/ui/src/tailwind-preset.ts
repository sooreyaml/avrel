const v = (name: string): string => `var(--avrel-${name})`;
const status = (name: string) => ({
  DEFAULT: v(`status-${name}`),
  bg: v(`status-${name}-bg`),
  border: v(`status-${name}-border`),
});

/** Tailwind CSS v3 preset. */
export const avrelTailwindPreset = {
  darkMode: ["selector", '[data-avrel-mode="dark"]'] as [string, string],
  theme: {
    extend: {
      colors: {
        avrel: {
          bg: v("bg"),
          surface: {
            DEFAULT: v("surface"),
            elevated: v("surface-elevated"),
            subtle: v("surface-subtle"),
          },
          "surface-elevated": v("surface-elevated"),
          "surface-subtle": v("surface-subtle"),
          border: { DEFAULT: v("border"), strong: v("border-strong") },
          "border-strong": v("border-strong"),
          ring: v("ring"),
          fg: { DEFAULT: v("fg"), muted: v("fg-muted"), subtle: v("fg-subtle") },
          "fg-muted": v("fg-muted"),
          "fg-subtle": v("fg-subtle"),
          accent: { DEFAULT: v("accent"), fg: v("accent-fg"), soft: v("accent-soft") },
          "accent-fg": v("accent-fg"),
          "accent-soft": v("accent-soft"),
          status: {
            running: status("running"),
            success: status("success"),
            warn: status("warn"),
            error: status("error"),
          },
        },
      },
      borderRadius: {
        "avrel-sm": v("radius-sm"),
        "avrel-md": v("radius-md"),
        "avrel-lg": v("radius-lg"),
      },
      fontFamily: {
        "avrel-sans": [v("font-sans")],
        "avrel-mono": [v("font-mono")],
      },
      transitionDuration: {
        "avrel-fast": v("duration-fast"),
        "avrel-normal": v("duration-normal"),
      },
      boxShadow: {
        "avrel-sm": v("shadow-sm"),
        "avrel-md": v("shadow-md"),
      },
      zIndex: {
        "avrel-content": v("z-content"),
        "avrel-sticky": v("z-sticky"),
        "avrel-nav": v("z-nav"),
        "avrel-sheet": v("z-sheet"),
        "avrel-gate": v("z-gate"),
        "avrel-toast": v("z-toast"),
      },
    },
  },
};

export default avrelTailwindPreset;
