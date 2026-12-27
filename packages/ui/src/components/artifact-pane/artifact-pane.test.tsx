import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible, mockMedia } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedArtifactPane } from "./connected.js";
import { ARTIFACT_HTML_CSP, ArtifactPane, artifactFilename, type AvrelArtifact } from "./index.js";

const malicious =
  '<html><head><meta http-equiv="Content-Security-Policy" content="default-src *">' +
  '<base href="https://evil.example/"></head><body>' +
  '<img src=x onerror="parent.document.body.dataset.pwned=1">' +
  "<script>parent.document.body.innerHTML='pwned'</script>" +
  '<form action="https://evil.example"><input name="token"></form></body></html>';

const artifacts: AvrelArtifact[] = [
  { id: "html", kind: "html", title: "Dashboard", content: malicious },
  { id: "code", kind: "code", title: "Script", content: "const answer = 42;", language: "ts" },
  {
    id: "md",
    kind: "markdown",
    title: "Notes",
    content:
      "# Meeting notes\n\n<script>window.pwned=true</script>\n\n[bad](javascript:alert(1))\n\n| A | B |\n| - | - |\n| 1 | 2 |",
  },
  {
    id: "diff",
    kind: "diff",
    title: "Changes",
    content: "@@ -1 +1 @@\n-old\n+new",
  },
];

const originalMedia = window.matchMedia;
let media: ReturnType<typeof mockMedia>;
beforeEach(() => {
  media = mockMedia();
});
afterEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMedia,
  });
  vi.restoreAllMocks();
});

function selectTab(name: string) {
  const tab = screen.getByRole("tab", { name });
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
  fireEvent.click(tab);
}

describe("ArtifactPane", () => {
  it("isolates HTML in a sandboxed iframe with a restrictive CSP", async () => {
    const { container } = render(<ArtifactPane artifacts={artifacts} />);
    const iframe = screen.getByTitle("Preview of Dashboard") as HTMLIFrameElement;
    const sandbox = (iframe.getAttribute("sandbox") ?? "").split(/\s+/).filter(Boolean);
    expect(iframe.hasAttribute("sandbox")).toBe(true);
    expect(sandbox).toEqual(["allow-scripts"]);
    for (const permission of [
      "allow-same-origin",
      "allow-top-navigation",
      "allow-forms",
      "allow-popups",
      "allow-modals",
    ]) {
      expect(sandbox).not.toContain(permission);
    }
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(iframe.hasAttribute("src")).toBe(false);
    const doc = new DOMParser().parseFromString(iframe.getAttribute("srcdoc") ?? "", "text/html");
    const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(csp?.getAttribute("content")).toBe(ARTIFACT_HTML_CSP);
    expect(ARTIFACT_HTML_CSP).toContain("default-src 'none'");
    expect(ARTIFACT_HTML_CSP).toContain("connect-src 'none'");
    expect(ARTIFACT_HTML_CSP).toContain("base-uri 'none'");
    expect(ARTIFACT_HTML_CSP).toContain("form-action 'none'");
    const all = Array.from(doc.querySelectorAll("*"));
    expect(all.indexOf(csp!)).toBeLessThan(all.indexOf(doc.querySelector("script")!));
    expect(all.indexOf(csp!)).toBeLessThan(all.indexOf(doc.querySelector("base")!));
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(document.body.dataset.pwned).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Source" }));
    expect(container.querySelector("iframe")).toBeNull();
    await waitFor(() => expect(container.textContent).toContain("<script>"));
    expect(container.querySelector("script")).toBeNull();
  });

  it("switches artifacts with keyboard tabs and renders markdown and diffs safely", async () => {
    const onSelect = vi.fn();
    const { container } = render(<ArtifactPane artifacts={artifacts} onSelect={onSelect} />);
    const first = screen.getByRole("tab", { name: "Dashboard" });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowRight" });
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("code"), { timeout: 10000 });
    await waitFor(() => expect(container.textContent).toContain("const answer = 42;"), {
      timeout: 10000,
    });

    selectTab("Notes");
    await screen.findByRole("heading", { name: "Meeting notes" }, { timeout: 10000 });
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    for (const element of Array.from(container.querySelectorAll("table, thead, tbody, tr"))) {
      for (const child of Array.from(element.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) expect(child.textContent?.trim()).not.toBe("");
      }
    }

    selectTab("Changes");
    await screen.findByRole("table", { name: "Diff for Changes" }, { timeout: 10000 });
    await expectAccessible();
  }, 20000);

  it("resizes with the keyboard within limits", () => {
    const onWidthChange = vi.fn();
    render(
      <ArtifactPane artifacts={[artifacts[1]!]} onWidthChange={onWidthChange}>
        <p>Conversation</p>
      </ArtifactPane>,
    );
    const separator = screen.getByRole("separator", { name: "Resize artifact pane" });
    expect(separator.getAttribute("aria-valuenow")).toBe("45");
    fireEvent.keyDown(separator, { key: "ArrowLeft" });
    expect(separator.getAttribute("aria-valuenow")).toBe("47");
    fireEvent.keyDown(separator, { key: "ArrowRight", shiftKey: true });
    expect(separator.getAttribute("aria-valuenow")).toBe("37");
    fireEvent.keyDown(separator, { key: "Home" });
    expect(separator.getAttribute("aria-valuenow")).toBe("20");
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(separator.getAttribute("aria-valuenow")).toBe("20");
    fireEvent.keyDown(separator, { key: "End" });
    expect(separator.getAttribute("aria-valuenow")).toBe("80");
    expect(onWidthChange).toHaveBeenLastCalledWith(80);
  });

  it("copies and downloads artifacts with sanitized filenames", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const create = vi.fn((_blob: Blob) => "blob:artifact");
    const revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    let downloaded = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded = this.download;
    });
    render(<ArtifactPane artifacts={[artifacts[1]!]} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy artifact" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("const answer = 42;"));
    fireEvent.click(screen.getByRole("button", { name: "Download artifact" }));
    expect(downloaded).toBe("Script.txt");
    expect(create.mock.calls[0]?.[0].type).toContain("text/plain");
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:artifact"));
    expect(artifactFilename({ ...artifacts[1]!, filename: "../../etc/passwd" })).not.toMatch(
      /[\\/]/,
    );
  });

  it("opens fullscreen and mobile sheets through a body portal", async () => {
    const onClose = vi.fn();
    render(
      <ArtifactPane artifacts={[artifacts[0]!]} onClose={onClose}>
        <p>Conversation</p>
      </ArtifactPane>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));
    let dialog = await screen.findByRole("dialog", { name: "Artifacts" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
    expect(dialog.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    act(() => media.set({ mobile: true }));
    dialog = await screen.findByRole("dialog", { name: "Artifacts" });
    expect(dialog.getAttribute("data-presentation")).toBe("mobile-sheet");
    await expectAccessible();
    fireEvent.click(screen.getByRole("button", { name: "Close artifacts" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByText("Conversation")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Open artifacts (1)" }));
    await screen.findByRole("dialog", { name: "Artifacts" });
  });

  it("handles empty, error, and closed states", () => {
    const { rerender } = render(<ArtifactPane artifacts={[]} />);
    expect(screen.getByText("No artifacts yet.")).toBeDefined();
    rerender(<ArtifactPane artifacts={[]} error="Unable to load artifact" />);
    expect(screen.getByRole("alert").textContent).toBe("Unable to load artifact");
    fireEvent.click(screen.getByRole("button", { name: "Close artifacts" }));
    expect(screen.getByRole("button", { name: "Open artifacts" })).toBeDefined();
  });

  it("renders connected artifacts and applies streamed deltas", async () => {
    const { store, container } = renderConnected(
      [
        event("artifact.open", 2, {
          artifact_id: "art1",
          kind: "html",
          title: "Live preview",
          content: "<p>Hello",
        }),
      ],
      <ConnectedArtifactPane />,
    );
    expect(screen.getByTitle("Preview of Live preview").getAttribute("srcdoc")).toContain(
      "<p>Hello",
    );
    act(() => {
      store.applyEvent(event("artifact.delta", 3, { artifact_id: "art1", delta: " world</p>" }));
      store.applyEvent(event("run.end", 4, { status: "completed" }));
    });
    await waitFor(() =>
      expect(screen.getByTitle("Preview of Live preview").getAttribute("srcdoc")).toContain(
        "<p>Hello world</p>",
      ),
    );
    act(() => {
      store.applyEvent(
        event("artifact.delta", 5, {
          artifact_id: "art1",
          delta: "<p>Replaced</p>",
          patch_mode: "replace",
        }),
      );
    });
    await waitFor(() =>
      expect(container.querySelector("iframe")?.getAttribute("srcdoc")).toContain(
        "<p>Replaced</p>",
      ),
    );
  });

  it("renders across all themes", async () => {
    await expectThemed(<ArtifactPane artifacts={[artifacts[0]!]} />, "artifact-pane");
  });
});
