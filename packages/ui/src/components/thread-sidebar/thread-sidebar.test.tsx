import { AvrelProvider } from "@avrel/adapters";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { event, setupConnected, startRun } from "../../../tests/connected-helpers.js";
import { expectAccessible, mockMedia } from "../../../tests/helpers.js";
import { ConnectedThreadSidebar } from "./connected.js";
import { ThreadSidebar, type AvrelThreadSummary } from "./index.js";

const now = new Date(2026, 11, 27, 12, 0, 0);
const threads: AvrelThreadSummary[] = [
  { id: "old", title: "Archive", updatedAt: new Date(2026, 10, 1) },
  {
    id: "today",
    title: "Quarterly planning",
    updatedAt: new Date(2026, 11, 27, 9),
    status: "running",
  },
  { id: "yesterday", title: "Design review", updatedAt: new Date(2026, 11, 26, 9) },
  { id: "week", title: "Research notes", updatedAt: new Date(2026, 11, 23, 9) },
];

let media: ReturnType<typeof mockMedia>;
beforeEach(() => {
  media = mockMedia();
});

function setup(extra: Partial<React.ComponentProps<typeof ThreadSidebar>> = {}) {
  const handlers = { onSelect: vi.fn(), onCreate: vi.fn(), onDelete: vi.fn() };
  const result = render(
    <ThreadSidebar threads={threads} activeId="today" now={now} {...handlers} {...extra} />,
  );
  return { ...result, ...handlers };
}

describe("ThreadSidebar", () => {
  it("groups conversations by date and marks the active conversation", async () => {
    const { container } = setup();
    expect(screen.getByRole("navigation", { name: "Conversations" })).toBeDefined();
    for (const label of ["Today", "Yesterday", "Previous 7 Days", "Older"]) {
      expect(screen.getByText(label)).toBeDefined();
    }
    expect(
      screen.getByRole("button", { name: /^Quarterly planning/ }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("button", { name: "Archive" }).hasAttribute("aria-current")).toBe(
      false,
    );
    await expectAccessible(container);
  });

  it("filters conversations and shows an empty search state", async () => {
    const { container } = setup();
    const search = screen.getByRole("searchbox", { name: "Search conversations" });
    fireEvent.change(search, { target: { value: "DESIGN" } });
    expect(screen.getByText("Design review")).toBeDefined();
    expect(screen.queryByText("Archive")).toBeNull();
    fireEvent.change(search, { target: { value: "nothing matches" } });
    expect(screen.getByText("No conversations match your search.")).toBeDefined();
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("empty-search");
    await expectAccessible(container);
  });

  it("supports arrow-key navigation, selection, and creation", () => {
    const { onSelect, onCreate } = setup();
    const first = screen.getByRole("button", { name: /^Quarterly planning/ });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Design review" }));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Archive" }));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(first);
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(onSelect).toHaveBeenCalledWith("old");
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it("collapses into a desktop rail and expands again", async () => {
    const onCollapsedChange = vi.fn();
    const { container } = setup({ onCollapsedChange });
    fireEvent.click(screen.getByRole("button", { name: "Collapse conversations" }));
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("collapsed");
    await expectAccessible(container);
    fireEvent.click(screen.getByRole("button", { name: "Expand conversations" }));
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("expanded");
  });

  it("requires confirmation before deleting", async () => {
    const { onDelete } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Delete Archive" }));
    expect(await screen.findByRole("dialog", { name: "Delete conversation" })).toBeDefined();
    expect(onDelete).not.toHaveBeenCalled();
    await expectAccessible();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete Archive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("old"));
  });

  it("opens and closes a mobile dialog drawer", async () => {
    media.set({ mobile: true });
    const { onSelect, container } = setup();
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("mobile-drawer");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open conversations" }));
    const dialog = await screen.findByRole("dialog", { name: "Conversations" });
    expect(dialog.getAttribute("data-variant")).toBe("drawer");
    await expectAccessible();
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(onSelect).toHaveBeenCalledWith("old");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    act(() => media.set({ mobile: false }));
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("expanded");
  });

  it("distinguishes loading and error states", () => {
    const retry = vi.fn();
    const { rerender } = setup({ loading: true });
    expect(screen.getByText("Loading conversations…")).toBeDefined();
    rerender(
      <ThreadSidebar
        threads={[]}
        onSelect={() => {}}
        onCreate={() => {}}
        error="Unable to load conversations"
        onRetry={retry}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Unable to load conversations");
    expect(screen.queryByText("No conversations yet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("ConnectedThreadSidebar", () => {
  it("derives conversation summaries from the adapter store", () => {
    const { store, transport } = setupConnected([startRun()]);
    store.addUserMessage("thread_2", "m2", "Second conversation");
    store.applyEvent(event("text.delta", 2, { message_id: "a1", delta: "Hi" }));
    const onSelect = vi.fn();
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedThreadSidebar onSelect={onSelect} onCreate={() => {}} />
      </AvrelProvider>,
    );
    expect(
      document.querySelector('[data-thread-select="thread_1"]')?.getAttribute("aria-current"),
    ).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Second conversation" }));
    expect(onSelect).toHaveBeenCalledWith("thread_2");
  });
});
