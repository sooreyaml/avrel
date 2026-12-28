import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CitationDrawer } from "../src/components/citation-drawer/index.js";
import { ConnectorStatusBar } from "../src/components/connector-status-bar/index.js";
import { ToolCallCard } from "../src/components/tool-call-card/index.js";
import { Icon } from "../src/primitives/icons.js";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const css = (file: string) => readFileSync(path.join(src, file), "utf8");

function rule(file: string, selector: string): string {
  const source = css(file).replace(/\/\*[\s\S]*?\*\//g, "");
  let index = source.indexOf(selector + " {");
  while (index > 0 && !/[}\n]/.test(source[index - 1] ?? "")) {
    index = source.indexOf(selector + " {", index + 1);
  }
  expect(index, selector).toBeGreaterThanOrEqual(0);
  const start = source.indexOf("{", index);
  return source.slice(start + 1, source.indexOf("}", start));
}

function layer(name: string): number {
  const match = css("tokens/base.css").match(new RegExp("--avrel-z-" + name + ":\\s*(\\d+)"));
  expect(match, name).not.toBeNull();
  return Number(match?.[1]);
}

describe("v2.1 visual regressions", () => {
  it("renders Phosphor icons at consistent sizes and forwards disclosure state", () => {
    const { container, rerender } = render(<Icon name="chevronRight" size={12} />);
    let icon = container.querySelector("svg")!;
    expect(icon.getAttribute("width")).toBe("16");
    expect(icon.getAttribute("data-weight")).toBe("regular");
    expect(icon.hasAttribute("data-open")).toBe(false);
    rerender(<Icon name="checkCircle" size={24} data-open="true" />);
    icon = container.querySelector("svg")!;
    expect(icon.getAttribute("width")).toBe("20");
    expect(icon.getAttribute("data-weight")).toBe("fill");
    expect(icon.getAttribute("data-open")).toBe("true");
  });

  it("hides collapsed tool details and updates the chevron when expanded", () => {
    const retry = vi.fn();
    const { container } = render(
      <ToolCallCard call={{ name: "search", status: "done", args: { q: "avrel" } }} />,
    );
    const trigger = screen.getByRole("button", { name: "search, done" });
    const body = container.querySelector<HTMLElement>(".avrel-tool-call-card__body");
    const chevron = container.querySelector(".avrel-tool-call-card__chevron")!;
    expect(body === null || body.hidden).toBe(true);
    expect(chevron.getAttribute("data-open")).toBeNull();
    fireEvent.click(trigger);
    expect(container.querySelector<HTMLElement>(".avrel-tool-call-card__body")?.hidden).toBe(false);
    expect(chevron.getAttribute("data-open")).toBe("true");
    fireEvent.click(trigger);
    const collapsed = container.querySelector<HTMLElement>(".avrel-tool-call-card__body");
    expect(collapsed === null || collapsed.hidden).toBe(true);
    expect(css("components/tool-call-card/tool-call-card.css")).toMatch(
      /\.avrel-tool-call-card__body\[hidden\],[^{]*\{\s*display:\s*none;/,
    );

    render(
      <ToolCallCard
        call={{ name: "fetch", status: "error", error: "Request failed" }}
        onRetry={retry}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("places the citation drawer on the right above site navigation", async () => {
    render(
      <CitationDrawer
        open
        onOpenChange={() => {}}
        citations={[
          { id: "c1", index: 1, title: "React documentation", sourceUrl: "https://react.dev" },
        ]}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Sources" });
    expect(dialog.getAttribute("data-variant")).toBe("citation");
    const drawer = rule(
      "components/citation-drawer/citation-drawer.css",
      ".avrel-dialog.avrel-citation-drawer",
    );
    expect(drawer).toContain("left: auto;");
    expect(drawer).toContain("z-index: var(--avrel-z-drawer);");
    expect(layer("nav")).toBeLessThan(layer("artifact-backdrop"));
    expect(layer("artifact-backdrop")).toBeLessThan(layer("artifact"));
    expect(layer("artifact")).toBeLessThan(layer("drawer-backdrop"));
    expect(layer("drawer-backdrop")).toBeLessThan(layer("drawer"));
    expect(layer("drawer")).toBeLessThan(layer("popover"));

    const sheet = rule(
      "components/artifact-pane/artifact-pane.css",
      '.avrel-dialog.avrel-artifact-pane--overlay[data-presentation="mobile-sheet"]',
    );
    expect(sheet).toContain("bottom: 0;");
    expect(sheet).toContain("top: auto;");
    const overlay = rule(
      "components/artifact-pane/artifact-pane.css",
      ".avrel-dialog.avrel-artifact-pane--overlay",
    );
    expect(overlay).toContain("position: fixed;");
    expect(overlay).toContain("z-index: var(--avrel-z-artifact);");
  });

  it("warns when only some connectors are healthy and keeps the popover in its content area", async () => {
    const { container, rerender } = render(
      <main>
        <ConnectorStatusBar
          transportStatus="connected"
          connectors={[
            { id: "github", name: "GitHub", status: "connected" },
            { id: "ci", name: "CI", status: "degraded" },
          ]}
        />
      </main>,
    );
    const dot = () => container.querySelector(".avrel-connector-status-bar__dot");
    expect(dot()?.getAttribute("data-tone")).toBe("warn");
    const main = container.querySelector("main")!;
    vi.spyOn(main, "getBoundingClientRect").mockReturnValue({
      left: 240,
      right: 1000,
      top: 0,
      bottom: 700,
      width: 760,
      height: 700,
      x: 240,
      y: 0,
      toJSON: () => ({}),
    });
    const trigger = screen.getByRole("button", { name: "Connectors 1/2" });
    fireEvent.click(trigger);
    const popover = await screen.findByRole("dialog", { name: "Connector health" });
    expect(popover.getAttribute("data-align")).toBe("start");
    expect(popover.style.getPropertyValue("--avrel-connector-popover-max")).toBe(
      "calc(100vw - 280px)",
    );

    rerender(
      <main>
        <ConnectorStatusBar
          transportStatus="connected"
          connectors={[
            { id: "github", name: "GitHub", status: "connected" },
            { id: "ci", name: "CI", status: "connected" },
          ]}
        />
      </main>,
    );
    expect(dot()?.getAttribute("data-tone")).toBe("success");
  });
});
