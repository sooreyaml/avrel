"use client";

import type { AvrelTheme, AvrelTokenName } from "@avrel/ui/controlled";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_THEME_SETTINGS,
  exportThemeCss,
  type ThemeSettings,
} from "../lib/theme";
import { CopyButtonInline } from "./code-snippet";

const PRESETS: readonly { value: AvrelTheme; label: string }[] = [
  { value: "minimal", label: "Minimal" },
  { value: "studio", label: "Studio" },
  { value: "terminal", label: "Terminal" },
];

const HIGH_LEVEL_TOKENS: readonly {
  token: AvrelTokenName;
  label: string;
  lightFallback: string;
  darkFallback: string;
}[] = [
  { token: "--avrel-bg", label: "Canvas", lightFallback: "#ffffff", darkFallback: "#0c0c0d" },
  { token: "--avrel-surface", label: "Surface", lightFallback: "#f4f4f4", darkFallback: "#141416" },
  { token: "--avrel-fg", label: "Ink", lightFallback: "#06131c", darkFallback: "#f4f4f6" },
  { token: "--avrel-accent", label: "Accent", lightFallback: "#076adb", darkFallback: "#5ca4ff" },
  { token: "--avrel-border", label: "Border", lightFallback: "#eeeeee", darkFallback: "#242428" },
];

export function ThemeCustomiser({
  settings,
  onChange,
}: {
  settings: ThemeSettings;
  onChange: (next: ThemeSettings) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function setToken(name: AvrelTokenName, value: string) {
    onChange({
      ...settings,
      tokens: { ...settings.tokens, [name]: value },
    });
  }

  const hasCustom =
    settings.theme !== DEFAULT_THEME_SETTINGS.theme ||
    Object.keys(settings.tokens).length > 0;

  return (
    <div className="theme-pop" ref={wrapRef}>
      <button
        type="button"
        className="icon-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Theme presets and token customiser"
        title="Customize theme"
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 2.25C4.82 2.25 2.25 4.67 2.25 7.65C2.25 10.63 4.82 13.05 8 13.05C8.55 13.05 9 12.6 9 12.05C9 11.79 8.9 11.55 8.74 11.37C8.58 11.2 8.49 10.97 8.49 10.72C8.49 10.17 8.94 9.72 9.49 9.72H10.75C12.41 9.72 13.75 8.38 13.75 6.72C13.75 4.18 11.17 2.25 8 2.25Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <circle cx="5.4" cy="7.2" r="0.85" fill="currentColor" />
          <circle cx="7.4" cy="5.3" r="0.85" fill="currentColor" />
          <circle cx="10.1" cy="5.5" r="0.85" fill="currentColor" />
        </svg>
        {hasCustom ? <span className="icon-btn__dot" aria-hidden="true" /> : null}
      </button>

      {open ? (
        <div className="theme-pop__panel" role="dialog" aria-label="Theme customiser">
          <div className="theme-pop__head">
            <span className="theme-pop__title">Theme &amp; Tokens</span>
            <button
              type="button"
              className="theme-pop__reset"
              onClick={() => onChange({ ...DEFAULT_THEME_SETTINGS, mode: settings.mode })}
            >
              Reset
            </button>
          </div>

          <div className="theme-pop__section">
            <span className="theme-pop__label">Preset</span>
            <div className="segmented" role="group" aria-label="Theme preset">
              {PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  className="segmented__btn"
                  aria-pressed={settings.theme === p.value}
                  data-active={settings.theme === p.value ? "true" : undefined}
                  onClick={() => onChange({ ...settings, theme: p.value })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="theme-pop__section">
            <span className="theme-pop__label">Palette overrides</span>
            <div className="theme-pop__colors">
              {HIGH_LEVEL_TOKENS.map(({ token, label, lightFallback, darkFallback }) => {
                const current =
                  settings.tokens[token] ??
                  (settings.mode === "dark" ? darkFallback : lightFallback);
                return (
                  <label className="color-row" key={token}>
                    <span className="color-row__name">{label}</span>
                    <span className="color-row__control">
                      <code className="color-row__hex">{current}</code>
                      <input
                        type="color"
                        className="color-row__picker"
                        value={/^#[0-9a-f]{6}$/i.test(current) ? current : lightFallback}
                        onChange={(e) => setToken(token, e.target.value)}
                        aria-label={`${label} color`}
                      />
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="theme-pop__foot">
            <CopyButtonInline
              text={exportThemeCss(settings)}
              label="Copy CSS"
              className="theme-pop__copy"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
