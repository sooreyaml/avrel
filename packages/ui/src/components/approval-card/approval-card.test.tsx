import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { createUser, expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedApprovalCard } from "./connected.js";
import { ApprovalCard, type ApprovalCardProps, type AvrelApprovalRequest } from "./index.js";

const request: AvrelApprovalRequest = {
  id: "a1",
  tool_name: "send_email",
  description: "Send the weekly report",
  args: { recipient: "ada@example.com", count: 2, urgent: false, account: "acct_1" },
  editable_fields: ["recipient", "count", "urgent"],
};

afterEach(() => {
  vi.useRealTimers();
});

function setup(extra: Partial<ApprovalCardProps> = {}) {
  const onApprove = vi.fn();
  const onDeny = vi.fn();
  const result = render(
    <ApprovalCard request={request} onApprove={onApprove} onDeny={onDeny} {...extra} />,
  );
  return { onApprove, onDeny, ...result };
}

describe("ApprovalCard", () => {
  it("approves once with the keyboard shortcut and locks duplicate actions", async () => {
    let resolve!: () => void;
    const onApprove = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const onDeny = vi.fn();
    render(<ApprovalCard request={request} onApprove={onApprove} onDeny={onDeny} />);
    const region = screen.getByRole("region", { name: "Tool approval required" });
    expect(document.getElementById(region.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Send the weekly report",
    );
    const approve = screen.getByRole("button", { name: "Approve" });
    expect(approve.getAttribute("aria-keyshortcuts")).toContain("Control+Enter");
    fireEvent.keyDown(approve, { key: "Enter", ctrlKey: true });
    fireEvent.click(approve);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(onApprove).toHaveBeenCalledOnce();
    expect(onApprove).toHaveBeenCalledWith();
    expect(onDeny).not.toHaveBeenCalled();
    expect(region.getAttribute("aria-busy")).toBe("true");
    await act(async () => resolve());
    expect(region.getAttribute("data-state")).toBe("approved");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("denies with a trimmed reason", async () => {
    const user = createUser();
    const { onDeny, onApprove } = setup();
    await user.click(screen.getByRole("button", { name: "Deny" }));
    await user.type(screen.getByLabelText("Denial reason (optional)"), "  Not now  ");
    await user.click(screen.getByRole("button", { name: "Deny" }));
    expect(onDeny).toHaveBeenCalledWith("Not now");
    expect(onApprove).not.toHaveBeenCalled();
    expect(screen.getByText("Denied")).toBeDefined();
  });

  it("validates edited arguments and preserves locked fields", async () => {
    const user = createUser();
    const { onApprove } = setup();
    await user.click(screen.getByRole("button", { name: "Edit arguments" }));
    expect(screen.queryByLabelText("account")).toBeNull();
    const count = screen.getByLabelText("count");
    await user.clear(count);
    await user.type(count, "many");
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    expect(count.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(count.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Enter a number.",
    );
    expect(onApprove).not.toHaveBeenCalled();
    await user.clear(count);
    await user.type(count, "3");
    await user.selectOptions(screen.getByLabelText("urgent"), "true");
    await expectAccessible();
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    expect(onApprove).toHaveBeenCalledWith({
      recipient: "ada@example.com",
      count: 3,
      urgent: true,
      account: "acct_1",
    });
  });

  it("rejects JSON edits to protected fields and can cancel editing", async () => {
    const user = createUser();
    const { onApprove } = setup();
    await user.click(screen.getByRole("button", { name: "Edit arguments" }));
    await user.click(screen.getByRole("button", { name: "Edit as JSON" }));
    const json = screen.getByLabelText("Editable arguments (JSON)");
    fireEvent.change(json, { target: { value: "{" } });
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    expect(screen.getByRole("alert").textContent).toContain("valid JSON");
    fireEvent.change(json, { target: { value: '{"account":"other"}' } });
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    expect(screen.getByRole("alert").textContent).toContain("cannot be edited");
    fireEvent.change(json, {
      target: { value: '{"recipient":"grace@example.com","count":1,"urgent":false}' },
    });
    await user.click(screen.getByRole("button", { name: "Edit as fields" }));
    expect((screen.getByLabelText("recipient") as HTMLInputElement).value).toBe(
      "grace@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Cancel editing" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith();
  });

  it("shows submission errors and allows retrying", async () => {
    const user = createUser();
    const onApprove = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce(undefined);
    setup({ onApprove });
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Network unavailable");
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Approved")).toBeDefined();
  });

  it("expires and disables actions", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T00:00:00Z"));
    const { onApprove } = setup({
      request: { ...request, expires_at: "2026-12-27T00:00:02Z" },
    });
    expect(screen.getByRole("timer").textContent).toContain("2s");
    act(() => {
      vi.advanceTimersByTime(2250);
    });
    expect(screen.getByRole("status").textContent).toContain("expired");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("redacts secrets and escapes untrusted text", () => {
    const { container } = setup({
      request: {
        tool_name: "login",
        title: '<img src=x onerror="alert(1)">',
        args: { password: "hidden-secret" },
      },
      redactKeys: ["password"],
      disabled: true,
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).not.toContain("hidden-secret");
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("renders a modal body portal and restores focus", async () => {
    const user = createUser();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <div data-testid="host">
          <button onClick={() => setOpen(true)}>Open approval</button>
          <ApprovalCard
            request={request}
            onApprove={() => {}}
            onDeny={() => {}}
            presentation="modal"
            open={open}
            onOpenChange={setOpen}
          />
        </div>
      );
    }
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Open approval" });
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Approve send_email?" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
    expect(screen.getByTestId("host").contains(dialog)).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
    await expectAccessible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("keeps a required modal open until a decision is made", async () => {
    const user = createUser();
    setup({ presentation: "modal" });
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeDefined();
  });

  it("submits connected approvals through the transport", async () => {
    const user = createUser();
    const { store, transport } = renderConnected(
      [
        event("hitl.approval_request", 2, {
          request_id: "a1",
          tool_name: "send_email",
          args: { recipient: "ada@example.com" },
          editable_fields: ["recipient"],
        }),
        event("hitl.approval_request", 3, {
          request_id: "a2",
          tool_name: "delete_file",
          args: {},
        }),
      ],
      <ConnectedApprovalCard />,
    );
    const submit = vi
      .spyOn(transport, "submitHitl")
      .mockRejectedValueOnce(new Error("Try again later"))
      .mockResolvedValue({ status: 200, conflict: false, body: null });
    await user.click(screen.getByRole("button", { name: "Edit arguments" }));
    fireEvent.change(screen.getByLabelText("recipient"), {
      target: { value: "grace@example.com" },
    });
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Try again later");
    await user.click(screen.getByRole("button", { name: "Approve with changes" }));
    await waitFor(() =>
      expect(submit).toHaveBeenLastCalledWith(
        "a1",
        expect.objectContaining({
          decision: "edited",
          edited_args: { recipient: "grace@example.com" },
        }),
      ),
    );
    act(() => {
      store.applyEvent(
        event("hitl.response", 4, {
          request_id: "a1",
          decision: "edited",
          edited_args: { recipient: "grace@example.com" },
        }),
      );
    });
    await screen.findByText("Approve delete_file?");
    await user.click(screen.getByRole("button", { name: "Deny" }));
    await user.click(screen.getByRole("button", { name: "Deny" }));
    await waitFor(() =>
      expect(submit).toHaveBeenLastCalledWith(
        "a2",
        expect.objectContaining({ decision: "denied" }),
      ),
    );
    act(() => {
      store.applyEvent(
        event("hitl.response", 5, { request_id: "a2", decision: "denied", actor: "user" }),
      );
    });
    expect(screen.getByText("Denied")).toBeDefined();
  });

  it("renders across all themes", async () => {
    await expectThemed(
      <ApprovalCard request={request} onApprove={() => {}} onDeny={() => {}} />,
      "approval-card",
    );
  });
});
