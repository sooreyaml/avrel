import { AvrelProvider } from "@avrel/adapters";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { setupConnected, startRun } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { ConnectedComposer } from "./connected.js";
import { Composer, type ComposerProps } from "./index.js";

const commands = [
  { name: "search", description: "Search the web" },
  { name: "summarize", description: "Summarize this conversation" },
  { name: "translate", description: "Translate text" },
];

function setup(props: Partial<ComposerProps> = {}) {
  const onSend = vi.fn();
  const result = render(<Composer onSend={onSend} {...props} />);
  const textarea = screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
  return { ...result, onSend, textarea };
}

describe("Composer", () => {
  it("submits with Enter and clears the draft", async () => {
    const { onSend, textarea, container } = setup();
    const send = screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(textarea, { target: { value: "Hello" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith({ content: "Hello", attachments: [] });
    expect(textarea.value).toBe("");
    await expectAccessible(container);
  });

  it("supports controlled values and modifier-only submission", () => {
    const onSend = vi.fn();
    function Controlled() {
      const [value, setValue] = useState("");
      return <Composer value={value} onChange={setValue} onSend={onSend} submitOn="mod-enter" />;
    }
    render(<Controlled />);
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Controlled" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(textarea.value).toBe("");
  });

  it("does not submit during IME composition", () => {
    const { onSend, textarea } = setup({ defaultValue: "入力" });
    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("navigates, selects, and dismisses slash commands with the keyboard", async () => {
    const { onSend, textarea, container } = setup({ slashCommands: commands });
    fireEvent.change(textarea, { target: { value: "/" } });
    expect(screen.getByRole("listbox", { name: "Slash commands" })).toBeDefined();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    fireEvent.keyDown(textarea, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]!.getAttribute("aria-selected")).toBe("true");
    expect(textarea.getAttribute("aria-activedescendant")).toBe(
      screen.getAllByRole("option")[1]!.id,
    );
    fireEvent.keyDown(textarea, { key: "ArrowUp" });
    fireEvent.keyDown(textarea, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[2]!.getAttribute("aria-selected")).toBe("true");
    await expectAccessible(container);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(textarea.value).toBe("/translate ");
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: "/se" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(textarea, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(textarea.value).toBe("/se");
  });

  it("accepts picked and dropped files, rejects oversized files, and removes chips", async () => {
    const onAttach = vi.fn();
    const onAttachmentReject = vi.fn();
    const { container, onSend, textarea } = setup({
      maxFiles: 2,
      maxFileSizeBytes: 10,
      onAttach,
      onAttachmentReject,
    });
    const small = new File(["abc"], "small.txt", { type: "text/plain" });
    const large = new File(["01234567890"], "large.txt", { type: "text/plain" });
    const dropped = new File(["xyz"], "dropped.txt", { type: "text/plain" });
    const extra = new File(["z"], "extra.txt", { type: "text/plain" });

    fireEvent.change(screen.getByLabelText("Choose attachments"), {
      target: { files: [small, large] },
    });
    expect(screen.getByText("small.txt")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("large.txt exceeds");
    expect(onAttachmentReject).toHaveBeenCalledWith([
      expect.objectContaining({ file: large, reason: "too-large" }),
    ]);

    const form = container.querySelector("form")!;
    const dataTransfer = { types: ["Files"], files: [dropped, extra] };
    fireEvent.dragEnter(form, { dataTransfer });
    expect(form.getAttribute("data-state")).toBe("drag-over");
    fireEvent.drop(form, { dataTransfer });
    expect(screen.getByText("dropped.txt")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("up to 2 files");
    expect(onAttach).toHaveBeenCalledTimes(2);
    await expectAccessible(container);

    fireEvent.click(screen.getByRole("button", { name: "Remove small.txt" }));
    expect(screen.queryByText("small.txt")).toBeNull();
    fireEvent.change(textarea, { target: { value: "Files" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(onSend.mock.calls[0]![0].attachments).toEqual([
      expect.objectContaining({ name: "dropped.txt", file: dropped }),
    ]);
    expect(screen.queryByText("dropped.txt")).toBeNull();
  });

  it("blocks sending while attachments upload", () => {
    setup({
      defaultValue: "Hello",
      attachments: [{ id: "a", name: "pending.pdf", status: "uploading" }],
    });
    expect(screen.getByText("Uploading…")).toBeDefined();
    expect(
      (screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("switches between Send and Stop and supports Escape to stop", async () => {
    const onStop = vi.fn();
    const onSend = vi.fn();
    const { rerender, container } = render(
      <Composer onSend={onSend} onStop={onStop} defaultValue="Hello" />,
    );
    expect(screen.getByRole("button", { name: "Send message" })).toBeDefined();
    rerender(<Composer onSend={onSend} onStop={onStop} defaultValue="Hello" isRunning />);
    const stop = screen.getByRole("button", { name: "Stop generating" });
    fireEvent.click(stop);
    fireEvent.keyDown(stop, { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    await expectAccessible(container);
    rerender(<Composer onSend={onSend} onStop={onStop} defaultValue="Hello" />);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDefined();
  });

  it("preserves the draft when sending fails", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("Network unavailable"));
    render(<Composer onSend={onSend} defaultValue="Keep me" />);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Network unavailable");
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Keep me");
  });

  it("disables all editing controls", () => {
    const { container, textarea } = setup({ disabled: true, defaultValue: "Hello" });
    expect(textarea.disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Attach files" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(container.querySelector("form")?.getAttribute("data-state")).toBe("disabled");
  });
});

describe("ConnectedComposer", () => {
  it("sends protocol messages with uploaded attachments", async () => {
    const { store, transport } = setupConnected();
    const create = vi.spyOn(transport, "createRun");
    const uploadAttachment = vi.fn(async () => ({
      id: "uploaded_1",
      name: "a.txt",
      url: "https://example.com/a.txt",
    }));
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedComposer uploadAttachment={uploadAttachment} />
      </AvrelProvider>,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Connected hello" } });
    fireEvent.change(screen.getByLabelText("Choose attachments"), {
      target: { files: [new File(["a"], "a.txt", { type: "text/plain" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0]![0]).toEqual({
      thread_id: "thread_1",
      message: {
        id: expect.any(String),
        content: "Connected hello",
        attachments: [{ id: "uploaded_1", name: "a.txt", url: "https://example.com/a.txt" }],
      },
    });
    await waitFor(() =>
      expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(""),
    );
    expect(
      Object.values(store.getSnapshot().messages).some((m) => m.content === "Connected hello"),
    ).toBe(true);
  });

  it("cancels the active run", async () => {
    const { store, transport } = setupConnected([startRun()]);
    const cancel = vi.spyOn(transport, "cancelRun");
    render(
      <AvrelProvider store={store} transportInstance={transport} threadId="thread_1">
        <ConnectedComposer />
      </AvrelProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    });
    expect(cancel).toHaveBeenCalledWith("run_1");
  });

  it("keeps the draft when no transport exists", async () => {
    const { store } = setupConnected();
    render(
      <AvrelProvider store={store} threadId="thread_1">
        <ConnectedComposer defaultValue="Draft" />
      </AvrelProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect((await screen.findByRole("alert")).textContent).toContain("No transport");
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Draft");
  });
});
