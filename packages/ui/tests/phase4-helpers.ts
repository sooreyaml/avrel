import { AvrelProvider } from "@avrel/adapters";
import type { AvrelEvent } from "@avrel/protocol";
import { act, fireEvent, render, type RenderResult } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { expect } from "vitest";

import { ThemeProvider } from "../src/components/theme-provider/index.js";
import type { AvrelMode, AvrelTheme } from "../src/lib/tokens.js";
import { setupConnected, startRun } from "./connected-helpers.js";
import { expectAccessible } from "./helpers.js";

export const THEME_COMBINATIONS: [AvrelTheme, AvrelMode][] = (
  ["minimal", "studio", "terminal"] as const
).flatMap((theme) =>
  (["light", "dark"] as const).map((mode): [AvrelTheme, AvrelMode] => [theme, mode]),
);

export function renderConnected(
  events: AvrelEvent[],
  node: ReactNode,
): RenderResult & ReturnType<typeof setupConnected> {
  const context = setupConnected([startRun(), ...events]);
  const result = render(
    createElement(
      AvrelProvider,
      { store: context.store, transportInstance: context.transport, threadId: "thread_1" },
      node,
    ),
  );
  return { ...context, ...result };
}

export async function expectThemed(node: ReactNode, component: string): Promise<void> {
  for (const [theme, mode] of THEME_COMBINATIONS) {
    const result = render(createElement(ThemeProvider, { theme, mode }, node));
    const element = document.querySelector('[data-avrel-component="' + component + '"]');
    expect(element).not.toBeNull();
    const themed = element!.closest("[data-avrel-theme]");
    expect(themed?.getAttribute("data-avrel-theme")).toBe(theme);
    expect(themed?.getAttribute("data-avrel-mode")).toBe(mode);
    await expectAccessible();
    result.unmount();
  }
}

/** Small keyboard and pointer helper built on the existing Testing Library dependency. */
export function createUser() {
  return {
    async click(element: HTMLElement) {
      await act(async () => {
        element.focus();
        fireEvent.pointerDown(element, { button: 0, ctrlKey: false, pointerType: "mouse" });
        fireEvent.mouseDown(element, { button: 0 });
        fireEvent.pointerUp(element, { button: 0, ctrlKey: false, pointerType: "mouse" });
        fireEvent.mouseUp(element, { button: 0 });
        fireEvent.click(element, { button: 0 });
      });
    },
    async type(element: HTMLElement, text: string) {
      const input = element as HTMLInputElement | HTMLTextAreaElement;
      fireEvent.change(input, { target: { value: input.value + text } });
    },
    async clear(element: HTMLElement) {
      fireEvent.change(element, { target: { value: "" } });
    },
    async selectOptions(element: HTMLElement, value: string) {
      fireEvent.change(element, { target: { value } });
    },
    async keyboard(keys: string) {
      const key = keys.replace(/^\{|\}$/g, "");
      await act(async () => {
        const target = document.activeElement ?? document.body;
        fireEvent.keyDown(target, { key });
        fireEvent.keyUp(target, { key });
      });
    },
  };
}

// Radix form controls measure themselves; jsdom does not implement ResizeObserver.
if (typeof window !== "undefined" && typeof window.ResizeObserver === "undefined") {
  class TestResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, "ResizeObserver", {
    configurable: true,
    writable: true,
    value: TestResizeObserver,
  });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    writable: true,
    value: TestResizeObserver,
  });
}
