"use client";

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useMemo,
  useState,
  type CSSProperties,
  type HTMLAttributes,
} from "react";

import { cn } from "../../lib/cn.js";
import { useIsomorphicLayoutEffect, useMediaQuery } from "../../lib/hooks.js";
import {
  AVREL_DENSITIES,
  AVREL_THEMES,
  AVREL_TOKEN_NAMES,
  type AvrelDensity,
  type AvrelMode,
  type AvrelResolvedMode,
  type AvrelTheme,
  type AvrelTokenName,
  type AvrelTokenOverrides,
} from "../../lib/tokens.js";

export type ThemeTokenMap = Partial<Record<AvrelTokenName, string>>;

export interface AvrelThemeContextValue {
  theme: AvrelTheme;
  mode: AvrelMode;
  resolvedMode: AvrelResolvedMode;
  density: AvrelDensity;
  tokens: ThemeTokenMap;
  setTheme: (theme: AvrelTheme) => void;
  setMode: (mode: AvrelMode) => void;
  setDensity: (density: AvrelDensity) => void;
}

const defaultContext: AvrelThemeContextValue = {
  theme: "minimal",
  mode: "light",
  resolvedMode: "light",
  density: "comfortable",
  tokens: {},
  setTheme: () => {},
  setMode: () => {},
  setDensity: () => {},
};

export const AvrelThemeContext = createContext<AvrelThemeContextValue>(defaultContext);

export function useAvrelTheme(): AvrelThemeContextValue {
  return useContext(AvrelThemeContext);
}

export interface ThemeProviderProps extends Omit<HTMLAttributes<HTMLDivElement>, "style"> {
  /** Preset name. Unspecified values inherit from a parent provider, then default to minimal. */
  theme?: AvrelTheme;
  /** Alias for `theme`. `theme` takes precedence when both are provided. */
  preset?: AvrelTheme;
  defaultTheme?: AvrelTheme;
  mode?: AvrelMode;
  defaultMode?: AvrelMode;
  density?: AvrelDensity;
  defaultDensity?: AvrelDensity;
  tokens?: AvrelTokenOverrides;
  scope?: "local" | "document";
  style?: CSSProperties;
  onThemeChange?: (theme: AvrelTheme) => void;
  onModeChange?: (mode: AvrelMode) => void;
  onDensityChange?: (density: AvrelDensity) => void;
}

const knownTokens = new Set<string>(AVREL_TOKEN_NAMES);

function normalizeTokens(tokens: AvrelTokenOverrides | undefined): ThemeTokenMap {
  const out: ThemeTokenMap = {};
  if (!tokens) return out;
  for (const [key, value] of Object.entries(tokens)) {
    const name = key.startsWith("--avrel-") ? key : `--avrel-${key}`;
    if (knownTokens.has(name) && typeof value === "string") {
      out[name as AvrelTokenName] = value;
    }
  }
  return out;
}

function validTheme(theme: AvrelTheme | undefined): AvrelTheme | undefined {
  return theme !== undefined && AVREL_THEMES.includes(theme) ? theme : undefined;
}

function validDensity(density: AvrelDensity | undefined): AvrelDensity | undefined {
  return density !== undefined && AVREL_DENSITIES.includes(density) ? density : undefined;
}

export function themeAttributes(
  context: Pick<AvrelThemeContextValue, "theme" | "mode"> & { density?: AvrelDensity },
) {
  return {
    "data-avrel-theme": context.theme,
    "data-avrel-preset": context.theme,
    "data-avrel-mode": context.mode,
    ...(context.density ? { "data-avrel-density": context.density } : {}),
  };
}

export function themeStyle(tokens: ThemeTokenMap): CSSProperties {
  return { ...tokens } as CSSProperties;
}

export const ThemeProvider = forwardRef<HTMLDivElement, ThemeProviderProps>(function ThemeProvider(
  {
    theme: themeProp,
    preset,
    defaultTheme,
    mode: modeProp,
    defaultMode,
    density: densityProp,
    defaultDensity,
    tokens,
    scope = "local",
    onThemeChange,
    onModeChange,
    onDensityChange,
    className,
    style,
    children,
    ...rest
  },
  ref,
) {
  const parent = useContext(AvrelThemeContext);
  const [localTheme, setLocalTheme] = useState<AvrelTheme | undefined>(defaultTheme);
  const [localMode, setLocalMode] = useState<AvrelMode | undefined>(defaultMode);
  const [localDensity, setLocalDensity] = useState<AvrelDensity | undefined>(defaultDensity);

  const theme =
    validTheme(themeProp) ?? validTheme(preset) ?? validTheme(localTheme) ?? parent.theme;
  const mode = modeProp ?? localMode ?? parent.mode;
  const density = validDensity(densityProp) ?? validDensity(localDensity) ?? parent.density;
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const resolvedMode: AvrelResolvedMode =
    mode === "system" ? (prefersDark ? "dark" : "light") : mode;

  const tokenKey = JSON.stringify(normalizeTokens(tokens));
  const mergedTokens = useMemo<ThemeTokenMap>(
    () => ({ ...parent.tokens, ...(JSON.parse(tokenKey) as ThemeTokenMap) }),
    [parent.tokens, tokenKey],
  );

  const setTheme = useCallback(
    (next: AvrelTheme) => {
      if (themeProp === undefined && preset === undefined) setLocalTheme(next);
      onThemeChange?.(next);
    },
    [themeProp, preset, onThemeChange],
  );
  const setMode = useCallback(
    (next: AvrelMode) => {
      if (modeProp === undefined) setLocalMode(next);
      onModeChange?.(next);
    },
    [modeProp, onModeChange],
  );
  const setDensity = useCallback(
    (next: AvrelDensity) => {
      if (densityProp === undefined) setLocalDensity(next);
      onDensityChange?.(next);
    },
    [densityProp, onDensityChange],
  );

  useIsomorphicLayoutEffect(() => {
    if (scope !== "document") return;
    const element = document.documentElement;
    const attributes = themeAttributes({ theme, mode, density });
    const previousAttributes = Object.keys(attributes).map(
      (key) => [key, element.getAttribute(key)] as const,
    );
    const previousTokens = Object.keys(mergedTokens).map(
      (key) =>
        [key, element.style.getPropertyValue(key), element.style.getPropertyPriority(key)] as const,
    );
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    for (const [key, value] of Object.entries(mergedTokens)) {
      if (value !== undefined) element.style.setProperty(key, value);
    }
    return () => {
      for (const [key, value] of previousAttributes) {
        if (value === null) element.removeAttribute(key);
        else element.setAttribute(key, value);
      }
      for (const [key, value, priority] of previousTokens) {
        if (value) element.style.setProperty(key, value, priority);
        else element.style.removeProperty(key);
      }
    };
  }, [scope, theme, mode, density, mergedTokens]);

  const context = useMemo<AvrelThemeContextValue>(
    () => ({
      theme,
      mode,
      resolvedMode,
      density,
      tokens: mergedTokens,
      setTheme,
      setMode,
      setDensity,
    }),
    [theme, mode, resolvedMode, density, mergedTokens, setTheme, setMode, setDensity],
  );

  const hasOverrides = Object.keys(mergedTokens).length > 0;
  return (
    <AvrelThemeContext.Provider value={context}>
      <div
        {...rest}
        ref={ref}
        className={cn("avrel-theme", className)}
        data-avrel-component="theme-provider"
        data-scope={scope}
        data-state={hasOverrides ? "custom-override" : mode}
        {...themeAttributes(context)}
        style={{ ...themeStyle(mergedTokens), ...style }}
      >
        {children}
      </div>
    </AvrelThemeContext.Provider>
  );
});
