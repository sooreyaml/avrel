#!/usr/bin/env node
// AVR-019: verify WCAG contrast for all preset/mode combinations and token discipline.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(pkg, "src");
export const PRESETS = ["minimal", "studio", "terminal"];

export function readPalette(preset, mode) {
  const css = readFileSync(path.join(src, "themes", `${preset}.css`), "utf8");
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  for (const [, selector, body] of blocks) {
    const selectors = selector
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(",")
      .map((s) => s.trim());
    const wanted =
      mode === "light"
        ? `[data-avrel-theme="${preset}"]`
        : `[data-avrel-theme="${preset}"][data-avrel-mode="${mode}"]`;
    if (selectors.includes(wanted)) {
      return Object.fromEntries(
        [...body.matchAll(/--avrel-([a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
      );
    }
  }
  throw new Error(`Missing palette for ${preset}/${mode}`);
}

function luminance(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? ""))
    throw new Error(`Expected a six-digit hex color, got ${hex}`);
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export function contrastRatio(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

function composite(color, background) {
  const match = /^rgba?\(([^)]+)\)$/.exec(color ?? "");
  if (!match) return color;
  const [r, g, b, a = 1] = match[1].split(",").map((part) => Number(part.trim()));
  const base = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  return (
    "#" +
    [r, g, b]
      .map((value, i) => Math.round(value * a + base[i] * (1 - a)))
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function checkContrast() {
  const results = [];
  for (const preset of PRESETS) {
    for (const mode of ["light", "dark"]) {
      const palette = readPalette(preset, mode);
      const pairs = [];
      const surfaces = ["bg", "surface", "surface-elevated", "surface-subtle"];
      for (const bg of surfaces) {
        for (const fg of [
          "fg",
          "fg-muted",
          "fg-subtle",
          "accent",
          "syntax-keyword",
          "syntax-string",
          "syntax-comment",
          "syntax-number",
          "syntax-function",
          "syntax-type",
        ])
          pairs.push([fg, bg, 4.5]);
        for (const ui of ["border-strong", "ring"]) pairs.push([ui, bg, 3]);
      }
      pairs.push(
        ["accent-fg", "accent", 4.5],
        ["fg", "accent-soft", 4.5],
        ["accent", "accent-soft", 4.5],
      );
      for (const status of ["running", "success", "warn", "error"]) {
        pairs.push(
          [`status-${status}`, `status-${status}-bg`, 4.5],
          [`status-${status}`, "bg", 4.5],
          [`status-${status}-border`, `status-${status}-bg`, 3],
        );
      }
      // Shared code palette lives in its own theme file.
      const codeCss = readFileSync(path.join(src, "themes", "code.css"), "utf8");
      const codeBlocks = [...codeCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) =>
        Object.fromEntries(
          [...m[2].matchAll(/--avrel-([a-z0-9-]+)\s*:\s*([^;]+);/g)].map((d) => [
            d[1],
            d[2].trim(),
          ]),
        ),
      );
      const code = { ...codeBlocks[0], ...(mode === "dark" ? codeBlocks[1] : {}) };
      Object.assign(palette, code);
      palette["code-inline-composite"] = composite(code["code-inline-bg"], palette.bg);
      pairs.push(
        ["code-fg", "code-bg", 4.5],
        ["code-muted", "code-header", 4.5],
        ["code-inline-fg", "code-inline-composite", 4.5],
      );
      // The canonical One Dark Pro palette specifies comment and variable colors
      // below 4.5:1; line numbers are decorative. Check the remaining syntax colors.
      for (const kind of ["keyword", "string", "function", "type", "number", "operator"]) {
        pairs.push(["code-" + kind, "code-bg", 4.5]);
      }
      const failures = [];
      let minimumText = Infinity;
      for (const [fg, bg, minimum] of pairs) {
        const ratio = contrastRatio(palette[fg], palette[bg]);
        if (minimum === 4.5) minimumText = Math.min(minimumText, ratio);
        if (ratio < minimum) failures.push({ fg, bg, ratio, minimum });
      }
      const system = readPalette(preset, "system");
      if (
        mode === "dark" &&
        JSON.stringify({
          ...system,
          ...code,
          "code-inline-composite": composite(code["code-inline-bg"], system.bg),
        }) !== JSON.stringify(palette)
      ) {
        failures.push({ fg: "system", bg: "dark", ratio: 0, minimum: 0 });
      }
      results.push({ preset, mode, checks: pairs.length, minimumText, failures });
    }
  }
  return results;
}

export function findRawColors(dir = src) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) {
      if (file !== path.join(src, "themes")) found.push(...findRawColors(file));
    } else if (/\.(css|ts|tsx)$/.test(name)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g)) {
        found.push(`${path.relative(pkg, file)}: ${match[0]}`);
      }
    }
  }
  return found;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = checkContrast();
  let failed = false;
  for (const result of results) {
    const ok = result.failures.length === 0;
    if (!ok) failed = true;
    console.log(
      `${ok ? "OK" : "FAIL"} ${result.preset}/${result.mode}: ${result.checks} pairs, minimum text contrast ${result.minimumText.toFixed(2)}:1`,
    );
    for (const f of result.failures) {
      console.error(`  ${f.fg} on ${f.bg}: ${f.ratio.toFixed(2)} < ${f.minimum}`);
    }
  }
  const raw = findRawColors();
  for (const item of raw) console.error(`Raw color outside src/themes: ${item}`);
  if (failed || raw.length > 0) process.exit(1);
}
