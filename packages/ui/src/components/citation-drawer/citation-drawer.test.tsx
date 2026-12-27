import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible, mockMedia } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedCitationDrawer } from "./connected.js";
import { CitationDrawer, type AvrelCitationSource } from "./index.js";

const citations: AvrelCitationSource[] = [
  {
    id: "c1",
    index: 1,
    title: "React documentation",
    sourceUrl: "https://react.dev/reference",
    snippet: "React lets you build user interfaces.",
    highlight: "user interfaces",
  },
  {
    id: "c2",
    index: 2,
    title: "Second source",
    sourceUrl: "https://example.com/article",
    snippet: "Another excerpt",
  },
];

const originalMedia = window.matchMedia;
afterEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMedia,
  });
});

describe("CitationDrawer", () => {
  it("opens in a body portal, closes with Escape, and restores focus", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <div data-testid="host">
          <CitationDrawer
            citations={citations}
            activeId="c2"
            open={open}
            onOpenChange={setOpen}
            trigger={<button>View sources</button>}
          />
        </div>
      );
    }
    render(<Host />);
    const trigger = screen.getByRole("button", { name: "View sources" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    act(() => trigger.focus());
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Sources" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
    expect(screen.getByTestId("host").contains(dialog)).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.querySelector('[aria-current="true"]')?.textContent).toContain("Second source");
    expect(dialog.querySelector("mark")?.textContent).toBe("user interfaces");
    const link = screen.getByRole("link", { name: /React documentation/ });
    expect(link.getAttribute("href")).toBe("https://react.dev/reference");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    await expectAccessible();
    fireEvent.keyDown(document.activeElement ?? dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "https://example.com/\npath",
    "https:\\\\evil.example",
    "//evil.example",
  ])("blocks unsafe citation URL %s", (sourceUrl) => {
    render(
      <CitationDrawer
        citations={[{ id: "x", index: 1, title: "Unsafe", sourceUrl }]}
        open
        onOpenChange={() => {}}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Link unavailable")).toBeDefined();
  });

  it("renders untrusted citation content as text", () => {
    render(
      <CitationDrawer
        citations={[
          {
            id: "x",
            index: 1,
            title: '<img src=x onerror="alert(1)">',
            snippet: "<script>alert(1)</script>",
            highlight: "script",
          },
        ]}
        open
        onOpenChange={() => {}}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("img, script")).toBeNull();
    expect(dialog.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("uses a mobile bottom sheet and closes with its close button", () => {
    mockMedia({ mobile: true });
    const onOpenChange = vi.fn();
    render(<CitationDrawer citations={[]} open onOpenChange={onOpenChange} />);
    expect(screen.getByRole("dialog").getAttribute("data-presentation")).toBe("bottom-sheet");
    expect(screen.getByText("No sources cited yet.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Close sources" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows errors", () => {
    render(
      <CitationDrawer citations={[]} open onOpenChange={() => {}} error="Sources unavailable" />,
    );
    expect(screen.getByRole("alert").textContent).toBe("Sources unavailable");
  });

  it("loads connected citations in order and filters by message", () => {
    const citation = (id: string, seq: number, index: number, message: string) =>
      event("citation.add", seq, {
        citation_id: id,
        message_id: message,
        index,
        source_url: "https://example.com/" + id,
        title: "Title " + id,
        snippet: "Snippet " + id,
      });
    const { store } = renderConnected(
      [citation("b", 2, 2, "m1"), citation("a", 3, 1, "m1"), citation("other", 4, 1, "m2")],
      <ConnectedCitationDrawer messageId="m1" open onOpenChange={() => {}} />,
    );
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
    act(() => {
      store.applyEvent(citation("c", 5, 3, "m1"));
    });
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("renders across all themes", async () => {
    await expectThemed(
      <CitationDrawer citations={citations} open onOpenChange={() => {}} />,
      "citation-drawer",
    );
  });
});
