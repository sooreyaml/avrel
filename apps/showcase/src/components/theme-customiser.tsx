"use client";

import { AVREL_TOKEN_NAMES, type AvrelTokenName } from "@avrel/ui/controlled";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  Textarea,
} from "@avrel/ui/primitives";
import { CopyButton } from "@avrel/ui/primitives";
import { useEffect, useState } from "react";
import { EDITABLE_COLORS, exportThemeCss, isSafeCssValue, type ThemeSettings } from "../lib/theme";

export function ThemeSelectors({
  settings,
  onChange,
  prefix,
}: {
  settings: ThemeSettings;
  onChange: (settings: ThemeSettings) => void;
  prefix: string;
}) {
  return (
    <>
      <label className="field" htmlFor={prefix + "-theme"}>
        <span>Theme</span>
        <Select
          id={prefix + "-theme"}
          value={settings.theme}
          onChange={(e) => {
            const value = e.target.value;
            if (value === "minimal" || value === "studio" || value === "terminal") {
              onChange({ ...settings, theme: value, tokens: {} });
            }
          }}
        >
          <option value="minimal">Minimal</option>
          <option value="studio">Studio</option>
          <option value="terminal">Terminal</option>
        </Select>
      </label>
      <label className="field" htmlFor={prefix + "-mode"}>
        <span>Mode</span>
        <Select
          id={prefix + "-mode"}
          value={settings.mode}
          onChange={(e) =>
            onChange({
              ...settings,
              mode: e.target.value === "dark" ? "dark" : "light",
              tokens: {},
            })
          }
        >
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </label>
    </>
  );
}

function readComputedTokens(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const element = document.querySelector("[data-showcase-root]");
  if (!element) return {};
  const style = getComputedStyle(element);
  return Object.fromEntries(
    AVREL_TOKEN_NAMES.map((name) => [name, style.getPropertyValue(name).trim()]),
  );
}

export function ThemeCustomiser({
  settings,
  onChange,
}: {
  settings: ThemeSettings;
  onChange: (settings: ThemeSettings) => void;
}) {
  const [open, setOpen] = useState(false);
  const [computed, setComputed] = useState<Record<string, string>>({});
  const [advanced, setAdvanced] = useState<AvrelTokenName>("--avrel-radius-md");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setComputed(readComputedTokens()));
    return () => cancelAnimationFrame(frame);
  }, [open, settings]);

  const valueOf = (name: AvrelTokenName) => settings.tokens[name] ?? computed[name] ?? "";

  function setToken(name: AvrelTokenName, value: string): boolean {
    if (!isSafeCssValue(value) || (typeof CSS !== "undefined" && !CSS.supports(name, value))) {
      return false;
    }
    onChange({ ...settings, tokens: { ...settings.tokens, [name]: value } });
    return true;
  }

  const css = exportThemeCss(settings);

  function download() {
    const blob = new Blob([css], { type: "text/css;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "avrel-" + settings.theme + "-" + settings.mode + ".css";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Customize theme</Button>
      </DialogTrigger>
      <DialogContent variant="drawer" className="theme-drawer" closeLabel="Close theme customiser">
        <DialogTitle>Theme customiser</DialogTitle>
        <DialogDescription>
          Choose a preset and adjust its tokens. Changes apply immediately.
        </DialogDescription>
        <div className="theme-drawer__body">
          <div className="theme-drawer__selectors">
            <ThemeSelectors settings={settings} onChange={onChange} prefix="customiser" />
          </div>
          <div className="theme-preview" aria-label="Theme preview">
            <strong>Live preview</strong>
            <span>Agent responses use your selected theme.</span>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setToken("--avrel-radius-md", "0px")}
            >
              Use square corners
            </Button>
          </div>
          <fieldset className="token-fields">
            <legend>Colors</legend>
            {EDITABLE_COLORS.map(([name, label]) => {
              const value = valueOf(name);
              const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
              return (
                <div className="token-fields__row" key={name}>
                  <label htmlFor={"token" + name}>
                    <span>{label}</span>
                    <code>{name}</code>
                  </label>
                  <Input
                    id={"token" + name}
                    type="color"
                    className="token-fields__color"
                    value={hex ?? ""}
                    onChange={(e) => setToken(name, e.target.value)}
                  />
                </div>
              );
            })}
          </fieldset>
          <form
            className="token-editor"
            onSubmit={(e) => {
              e.preventDefault();
              if (setToken(advanced, draft.trim())) {
                setError(null);
              } else {
                setError("Enter a valid CSS value without semicolons, braces, or URLs.");
              }
            }}
          >
            <label className="field" htmlFor="advanced-token">
              <span>Any Avrel token</span>
              <Select
                id="advanced-token"
                value={advanced}
                onChange={(e) => {
                  const next = AVREL_TOKEN_NAMES.find((n) => n === e.target.value);
                  if (next) {
                    setAdvanced(next);
                    setDraft("");
                    setError(null);
                  }
                }}
              >
                {AVREL_TOKEN_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="field" htmlFor="advanced-value">
              <span>Value</span>
              <Input
                id="advanced-value"
                value={draft}
                placeholder={valueOf(advanced)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "advanced-error" : undefined}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            {error ? (
              <p id="advanced-error" className="error-text" role="alert">
                {error}
              </p>
            ) : null}
            <div className="actions">
              <Button type="submit">Apply token</Button>
              <Button
                onClick={() => onChange({ ...settings, tokens: {} })}
                disabled={Object.keys(settings.tokens).length === 0}
              >
                Reset overrides
              </Button>
            </div>
          </form>
          <div className="theme-export">
            <div className="theme-export__heading">
              <label htmlFor="theme-css">Export CSS</label>
              <CopyButton getText={() => css} label="Copy theme CSS" text="Copy CSS" />
            </div>
            <Textarea
              id="theme-css"
              readOnly
              value={css}
              rows={8}
              spellCheck={false}
              className="code-textarea"
            />
            <p className="muted">Paste this after the Avrel stylesheet in your application.</p>
            <div className="actions">
              <Button onClick={download}>Download CSS</Button>
              <DialogClose asChild>
                <Button variant="primary">Done</Button>
              </DialogClose>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
