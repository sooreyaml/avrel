import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectAccessible, mockMedia } from "../../../tests/helpers.js";
import { cn } from "../../lib/cn.js";
import {
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  RadioGroupItem,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../primitives/index.js";
import avrelTailwindPreset from "../../tailwind-preset.js";
import { ThemeProvider, useAvrelTheme } from "./index.js";

let media: ReturnType<typeof mockMedia>;
beforeEach(() => {
  media = mockMedia();
});
afterEach(() => {
  vi.restoreAllMocks();
});

function Probe() {
  const theme = useAvrelTheme();
  return (
    <div>
      <output data-testid="probe">
        {theme.theme}/{theme.mode}/{theme.resolvedMode}
      </output>
      <button onClick={() => theme.setMode("dark")}>Dark</button>
      <button onClick={() => theme.setTheme("terminal")}>Terminal</button>
    </div>
  );
}

describe("ThemeProvider", () => {
  it("defaults to a local minimal light theme", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const root = screen.getByTestId("probe").parentElement!.parentElement!;
    expect(root.getAttribute("data-avrel-theme")).toBe("minimal");
    expect(root.getAttribute("data-avrel-preset")).toBe("minimal");
    expect(root.getAttribute("data-avrel-mode")).toBe("light");
    expect(root.getAttribute("data-avrel-component")).toBe("theme-provider");
    expect(document.documentElement.hasAttribute("data-avrel-theme")).toBe(false);
  });

  it.each(
    (["minimal", "studio", "terminal"] as const).flatMap((theme) =>
      (["light", "dark"] as const).map((mode) => [theme, mode] as const),
    ),
  )("renders %s in %s mode", (theme, mode) => {
    const { container } = render(
      <ThemeProvider theme={theme} mode={mode} className="custom">
        content
      </ThemeProvider>,
    );
    const root = container.firstElementChild!;
    expect(root.getAttribute("data-avrel-theme")).toBe(theme);
    expect(root.getAttribute("data-avrel-preset")).toBe(theme);
    expect(root.getAttribute("data-avrel-mode")).toBe(mode);
    expect(root.getAttribute("data-state")).toBe(mode);
    expect(root.classList.contains("custom")).toBe(true);
  });

  it("applies token overrides and inherits them in nested providers", () => {
    const { container } = render(
      <ThemeProvider
        preset="studio"
        mode="dark"
        tokens={{ "--avrel-radius-md": "1rem", accent: "var(--avrel-fg)" }}
      >
        <ThemeProvider data-testid="nested" tokens={{ "--avrel-radius-md": "2rem" }}>
          nested
        </ThemeProvider>
      </ThemeProvider>,
    );
    const root = container.firstElementChild as HTMLElement;
    const nested = screen.getByTestId("nested");
    expect(root.style.getPropertyValue("--avrel-radius-md")).toBe("1rem");
    expect(root.getAttribute("data-state")).toBe("custom-override");
    expect(nested.style.getPropertyValue("--avrel-radius-md")).toBe("2rem");
    expect(nested.style.getPropertyValue("--avrel-accent")).toBe("var(--avrel-fg)");
    expect(nested.getAttribute("data-avrel-theme")).toBe("studio");
    expect(nested.getAttribute("data-avrel-mode")).toBe("dark");
  });

  it("applies document scope and restores previous document attributes", () => {
    const html = document.documentElement;
    html.setAttribute("data-avrel-theme", "minimal");
    html.style.setProperty("--avrel-radius-sm", "3px");
    const { rerender, unmount } = render(
      <ThemeProvider scope="document" theme="terminal" mode="dark" tokens={{ "radius-sm": "0px" }}>
        x
      </ThemeProvider>,
    );
    expect(html.getAttribute("data-avrel-theme")).toBe("terminal");
    expect(html.getAttribute("data-avrel-preset")).toBe("terminal");
    expect(html.getAttribute("data-avrel-mode")).toBe("dark");
    expect(html.style.getPropertyValue("--avrel-radius-sm")).toBe("0px");

    rerender(
      <ThemeProvider scope="document" theme="studio" mode="light">
        x
      </ThemeProvider>,
    );
    expect(html.getAttribute("data-avrel-theme")).toBe("studio");
    expect(html.style.getPropertyValue("--avrel-radius-sm")).toBe("3px");
    unmount();
    expect(html.getAttribute("data-avrel-theme")).toBe("minimal");
    expect(html.hasAttribute("data-avrel-mode")).toBe(false);
    expect(html.hasAttribute("data-avrel-preset")).toBe(false);
    html.removeAttribute("data-avrel-theme");
    html.style.removeProperty("--avrel-radius-sm");
  });

  it("tracks system color scheme changes and cleans up listeners", () => {
    const { unmount } = render(
      <ThemeProvider mode="system">
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("minimal/system/light");
    act(() => media.set({ dark: true }));
    expect(screen.getByTestId("probe").textContent).toBe("minimal/system/dark");
    act(() => media.set({ dark: false }));
    expect(screen.getByTestId("probe").textContent).toBe("minimal/system/light");
    unmount();
    expect(media.listenerCount()).toBe(0);
  });

  it("supports uncontrolled changes and reports controlled changes", () => {
    const onModeChange = vi.fn();
    const { rerender } = render(
      <ThemeProvider onModeChange={onModeChange}>
        <Probe />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByText("Dark"));
    fireEvent.click(screen.getByText("Terminal"));
    expect(screen.getByTestId("probe").textContent).toBe("terminal/dark/dark");
    expect(onModeChange).toHaveBeenCalledWith("dark");

    rerender(
      <ThemeProvider mode="light" onModeChange={onModeChange}>
        <Probe />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByText("Dark"));
    expect(screen.getByTestId("probe").textContent).toBe("terminal/light/light");
  });

  it("hydrates system theme without mismatches", async () => {
    const tree = (
      <ThemeProvider theme="studio" mode="system">
        <Probe />
      </ThemeProvider>
    );
    const html = renderToString(tree);
    expect(html.replaceAll("<!-- -->", "")).toContain("studio/system/light");
    media.set({ dark: true });
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError: recoverable });
    });
    expect(container.textContent).toContain("studio/system/dark");
    expect(recoverable).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    act(() => root?.unmount());
    container.remove();
  });
});

describe("tokens and utilities", () => {
  it("merges classes and exports a Tailwind v3 preset", () => {
    expect(cn("avrel-button", false, "bg-avrel-bg", "bg-avrel-surface")).toBe(
      "avrel-button bg-avrel-surface",
    );
    expect(avrelTailwindPreset.theme.extend.colors.avrel.bg).toBe("var(--avrel-bg)");
    const css = readFileSync(resolve(__dirname, "../../tokens/base.css"), "utf8");
    expect(css).toContain("@theme inline");
  });

  it("defines a distinct central stacking scale and accessible form fonts", () => {
    const base = readFileSync(resolve(__dirname, "../../tokens/base.css"), "utf8");
    const z = [...base.matchAll(/--avrel-z-[a-z-]+:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(z.length).toBeGreaterThan(5);
    expect(new Set(z).size).toBe(z.length);
    const primitives = readFileSync(resolve(__dirname, "../../primitives/primitives.css"), "utf8");
    expect(primitives).toContain("font-size: max(16px, 1em)");
  });
});

describe("shared primitives", () => {
  it("renders accessible Radix primitives with theme-aware portals", async () => {
    render(
      <ThemeProvider theme="terminal" mode="dark" tokens={{ "--avrel-radius-md": "0px" }}>
        <Collapsible>
          <CollapsibleTrigger>Details</CollapsibleTrigger>
          <CollapsibleContent>Hidden details</CollapsibleContent>
        </Collapsible>
        <Tabs defaultValue="a">
          <TabsList aria-label="Views">
            <TabsTrigger value="a">A</TabsTrigger>
            <TabsTrigger value="b">B</TabsTrigger>
          </TabsList>
          <TabsContent value="a">Panel A</TabsContent>
          <TabsContent value="b">Panel B</TabsContent>
        </Tabs>
        <Checkbox aria-label="Remember" />
        <RadioGroup aria-label="Choice" defaultValue="one">
          <RadioGroupItem value="one" aria-label="One" />
          <RadioGroupItem value="two" aria-label="Two" />
        </RadioGroup>
        <ScrollArea>Scrollable content</ScrollArea>
        <Popover>
          <PopoverTrigger>Open popover</PopoverTrigger>
          <PopoverContent>Popover body</PopoverContent>
        </Popover>
        <Dialog>
          <DialogTrigger>Open dialog</DialogTrigger>
          <DialogContent>
            <DialogTitle>Dialog heading</DialogTitle>
            <DialogDescription>Dialog description</DialogDescription>
          </DialogContent>
        </Dialog>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByText("Hidden details")).toBeDefined();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "B" }), { button: 0 });
    fireEvent.click(screen.getByRole("tab", { name: "B" }));
    expect(screen.getByRole("tab", { name: "B" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("checkbox", { name: "Remember" }));
    expect(screen.getByRole("checkbox", { name: "Remember" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Two" }));
    expect(screen.getByRole("radio", { name: "Two" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Open popover" }));
    const popover = await screen.findByText("Popover body");
    expect(popover.getAttribute("data-avrel-theme")).toBe("terminal");
    expect(popover.closest("[data-avrel-portal-root]")).not.toBeNull();
    fireEvent.keyDown(popover, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Open dialog" }));
    const dialog = await screen.findByRole("dialog", { name: "Dialog heading" });
    expect(dialog.getAttribute("data-avrel-mode")).toBe("dark");
    expect(dialog.parentElement?.hasAttribute("data-avrel-portal-root")).toBe(true);
    expect(document.querySelectorAll("[data-avrel-portal-root]")).toHaveLength(1);
    await expectAccessible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    for (const name of ["collapsible", "tabs", "checkbox", "radio-group", "scroll-area"]) {
      expect(document.querySelector(`[data-avrel-component="${name}"]`)).not.toBeNull();
    }
  });
});
