import {
  AVREL_THEMES,
  AVREL_TOKEN_NAMES,
  type AvrelResolvedMode,
  type AvrelTheme,
  type AvrelTokenName,
} from "@avrel/ui/controlled";

export interface ThemeSettings {
  theme: AvrelTheme;
  mode: AvrelResolvedMode;
  tokens: Partial<Record<AvrelTokenName, string>>;
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  theme: "minimal",
  mode: "light",
  tokens: {},
};
export const THEME_STORAGE_KEY = "avrel-showcase-theme";

export const EDITABLE_COLORS = [
  ["--avrel-bg", "Background"],
  ["--avrel-surface", "Surface"],
  ["--avrel-surface-elevated", "Elevated surface"],
  ["--avrel-fg", "Text"],
  ["--avrel-fg-muted", "Muted text"],
  ["--avrel-accent", "Accent"],
  ["--avrel-accent-fg", "Accent text"],
  ["--avrel-border", "Border"],
  ["--avrel-ring", "Focus ring"],
] as const satisfies readonly (readonly [AvrelTokenName, string])[];

export function isSafeCssValue(value: string): boolean {
  return (
    value.trim().length > 0 && value.length <= 300 && !/[;{}<>\\]|\/\*|\*\/|url\s*\(/i.test(value)
  );
}

export function parseThemeSettings(raw: string | null): ThemeSettings {
  if (!raw) return DEFAULT_THEME_SETTINGS;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return DEFAULT_THEME_SETTINGS;
    const d = data as Record<string, unknown>;
    const theme = AVREL_THEMES.find((t) => t === d["theme"]) ?? DEFAULT_THEME_SETTINGS.theme;
    const mode = d["mode"] === "dark" ? "dark" : "light";
    const tokens: Partial<Record<AvrelTokenName, string>> = {};
    if (d["tokens"] && typeof d["tokens"] === "object") {
      const saved = d["tokens"] as Record<string, unknown>;
      for (const name of AVREL_TOKEN_NAMES) {
        const value = saved[name];
        if (typeof value === "string" && isSafeCssValue(value)) tokens[name] = value;
      }
    }
    return { theme, mode, tokens };
  } catch {
    return DEFAULT_THEME_SETTINGS;
  }
}

export function exportThemeCss(settings: ThemeSettings): string {
  const { theme, mode, tokens } = settings;
  const declarations = Object.entries(tokens)
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && isSafeCssValue(entry[1]),
    )
    .map(([name, value]) => "  " + name + ": " + value.trim() + ";");
  return [
    "/* Avrel custom theme: " + theme + " / " + mode + ". Import after @avrel/ui/styles.css. */",
    ':root[data-avrel-theme="' + theme + '"][data-avrel-mode="' + mode + '"],',
    '[data-avrel-theme="' + theme + '"][data-avrel-mode="' + mode + '"] {',
    "  color-scheme: " + mode + ";",
    ...declarations,
    "}",
    "",
  ].join("\n");
}
