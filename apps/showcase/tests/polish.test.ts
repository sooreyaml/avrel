import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const read = (file: string) => readFileSync(path.join(src, file), "utf8");
const css = read("app/globals.css");

function rule(selector: string, source = css): string {
  const blocks = source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g);
  for (const block of blocks) {
    if (block[1]?.trim() === selector) return block[2] ?? "";
  }
  return "";
}

describe("Showcase polish regressions", () => {
  it("uses neutral Avrel branding in the footer and demo data", () => {
    expect(read("components/shell.tsx")).toContain(
      "<span>Avrel · Open-source agentic UI kit</span>",
    );
    expect(read("components/component-preview.tsx")).toContain('recipients: ["team@avrelkit.com"]');
    for (const file of [
      "components/shell.tsx",
      "components/component-preview.tsx",
      "app/docs/page.tsx",
      "lib/catalog.ts",
    ]) {
      expect(read(file)).not.toMatch(/\bYAML\b|yamlgroup/i);
    }
  });

  it("lets gallery stages grow with their previews and fills wide component previews", () => {
    const stage = rule(".gallery-card__stage");
    expect(stage).toContain("min-height: 360px");
    expect(stage).not.toMatch(/(?:^|\s)height:\s*\d/);
    expect(stage).not.toContain("overflow: hidden");
    expect(rule(".gallery-card__stage-inner")).not.toContain("overflow: hidden");
    expect(css).not.toContain(".gallery-card__stage::after");
    expect(
      rule('.component-preview > .avrel-thread-sidebar:not([data-state="collapsed"])'),
    ).toContain("width: 100%");
    expect(
      rule(".component-preview > .avrel-artifact-pane__layout > .avrel-artifact-pane"),
    ).toContain("width: 100%");
    const mini = rule(
      [
        ".component-preview--mini > .avrel-thread-sidebar",
        ".component-preview--mini > .avrel-message-thread",
        ".component-preview--mini > .avrel-artifact-pane__layout > .avrel-artifact-pane",
      ].join(",\n"),
    );
    expect(mini).toContain("height: auto");
  });

  it("aligns replay controls inline with consistent spacing", () => {
    const controls = rule(".replay-bar__speed,\n.replay-bar__check");
    expect(controls).toContain("flex-direction: row");
    expect(controls).toContain("align-items: center");
    expect(controls).toContain("gap: 8px");
    expect(rule(".replay-bar__progress")).toContain("gap: 12px");
    expect(read("components/replay-bar.tsx").match(/className="replay-bar__check"/g)).toHaveLength(
      2,
    );
  });

  it("keeps mobile hero scenario tabs on one scrollable row", () => {
    const mobile = css.slice(css.indexOf("@media (max-width: 767px)"));
    const tabs = rule(".agent-window__tabs", mobile);
    for (const declaration of [
      "overflow-x: auto",
      "white-space: nowrap",
      "flex-wrap: nowrap",
      "-webkit-overflow-scrolling: touch",
      "scrollbar-width: none",
    ]) {
      expect(tabs).toContain(declaration);
    }
    expect(rule(".agent-window__tab", mobile)).toContain("flex: 0 0 auto");
  });
});
