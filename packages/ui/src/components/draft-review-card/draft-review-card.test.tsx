import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedDraftReviewCard } from "./connected.js";
import { parseUnifiedDiff } from "./diff-viewer.js";
import { DraftReviewCard, type AvrelDraftPayload } from "./index.js";

const email: AvrelDraftPayload = {
  kind: "email",
  recipients: ["ada@example.com"],
  subject: "Weekly report",
  content: "Here is the report.",
};
const diff = [
  "--- a/app.ts",
  "+++ b/app.ts",
  "@@ -1,2 +1,2 @@",
  " const keep = 1;",
  "-const old = 2;",
  '+const next = "<script>alert(1)</script>";',
  "",
].join("\n");
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("DraftReviewCard", () => {
  it("accepts an unchanged draft once", async () => {
    const onAccept = vi.fn();
    render(<DraftReviewCard draft={email} onAccept={onAccept} onReject={() => {}} />);
    expect(screen.getByText("ada@example.com")).toBeDefined();
    await expectAccessible();
    const accept = screen.getByRole("button", { name: "Accept" });
    fireEvent.click(accept);
    fireEvent.click(accept);
    await screen.findByText("Accepted");
    expect(onAccept).toHaveBeenCalledOnce();
    expect(onAccept).toHaveBeenCalledWith();
  });

  it("edits email fields, validates content, and submits changes", async () => {
    const onAccept = vi.fn();
    const onEdit = vi.fn();
    render(
      <DraftReviewCard draft={email} onAccept={onAccept} onReject={() => {}} onEdit={onEdit} />,
    );
    click("Edit");
    change("Body", "   ");
    click("Accept");
    expect(screen.getByRole("alert").textContent).toContain("cannot be empty");
    expect(screen.getByLabelText("Body").getAttribute("aria-invalid")).toBe("true");
    expect(onAccept).not.toHaveBeenCalled();
    change("To", "grace@example.com, alan@example.com");
    change("Subject", "Updated report");
    change("Body", "Updated body");
    await expectAccessible();
    click("Accept");
    await waitFor(() =>
      expect(onAccept).toHaveBeenCalledWith("Updated body", {
        kind: "email",
        recipients: ["grace@example.com", "alan@example.com"],
        subject: "Updated report",
        content: "Updated body",
      }),
    );
    expect(onEdit).toHaveBeenCalled();
  });

  it("cancels edits and preserves local edits across upstream updates", () => {
    const props = { onAccept: vi.fn(), onReject: vi.fn() };
    const { rerender } = render(<DraftReviewCard draft={email} {...props} />);
    rerender(<DraftReviewCard draft={{ ...email, content: "Upstream" }} {...props} />);
    expect(screen.getByText("Upstream")).toBeDefined();
    click("Edit");
    change("Body", "Local edit");
    rerender(<DraftReviewCard draft={{ ...email, content: "Newer upstream" }} {...props} />);
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe("Local edit");
    click("Cancel");
    expect(screen.getByText("Newer upstream")).toBeDefined();
  });

  it("rejects messages with a reason and retries failures", async () => {
    const onReject = vi
      .fn()
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(undefined);
    render(
      <DraftReviewCard
        draft={{ kind: "message", content: "Hello team", channel: "#general" }}
        onAccept={() => {}}
        onReject={onReject}
        editable={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByText("#general")).toBeDefined();
    click("Reject");
    change("Rejection reason (optional)", "Too early");
    click("Reject");
    expect((await screen.findByRole("alert")).textContent).toBe("Offline");
    click("Reject");
    await screen.findByText("Reason: Too early");
    expect(onReject).toHaveBeenLastCalledWith("Too early");
  });

  it("renders code diffs accessibly without interpreting HTML", async () => {
    const { container } = render(
      <DraftReviewCard
        draft={{ kind: "code_diff", content: diff, filename: "app.ts" }}
        onAccept={() => {}}
        onReject={() => {}}
      />,
    );
    const region = await screen.findByRole("region", { name: "Diff for app.ts" });
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(screen.getByRole("table", { name: "Diff for app.ts" })).toBeDefined();
    expect(screen.getByText("1 addition")).toBeDefined();
    expect(screen.getByText("1 deletion")).toBeDefined();
    expect(container.querySelector("script")).toBeNull();
    expect(region.textContent).toContain("<script>alert(1)</script>");
    expect(parseUnifiedDiff(diff).map((line) => line.kind)).toEqual([
      "meta",
      "meta",
      "hunk",
      "context",
      "remove",
      "add",
    ]);
    await expectAccessible();
  });

  it("disables expired drafts and renders modal portals", async () => {
    const { rerender } = render(
      <DraftReviewCard
        draft={email}
        onAccept={() => {}}
        onReject={() => {}}
        expiresAt="2020-01-01T00:00:00Z"
      />,
    );
    expect(screen.getByText("This draft review has expired.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    rerender(
      <DraftReviewCard
        key="modal"
        draft={email}
        onAccept={() => {}}
        onReject={() => {}}
        presentation="modal"
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Review email" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
  });

  it.each(["original", "edited", "rejected"] as const)(
    "submits a connected %s draft",
    async (mode) => {
      const { transport } = renderConnected(
        [
          event("hitl.approval_request", 2, {
            request_id: "plain",
            tool_name: "delete_file",
            args: {},
          }),
          event("hitl.approval_request", 3, {
            request_id: "d1",
            tool_name: "send_email",
            args: { thread: "t1" },
            draft: email,
          }),
        ],
        <ConnectedDraftReviewCard />,
      );
      const submit = vi
        .spyOn(transport, "submitHitl")
        .mockResolvedValue({ status: 200, conflict: false, body: null });
      if (mode === "edited") {
        click("Edit");
        change("Body", "Changed");
        click("Accept");
        await waitFor(() =>
          expect(submit).toHaveBeenCalledWith(
            "d1",
            expect.objectContaining({
              decision: "edited",
              edited_args: { thread: "t1", draft: { ...email, content: "Changed" } },
            }),
          ),
        );
      } else if (mode === "rejected") {
        click("Reject");
        click("Reject");
        await waitFor(() =>
          expect(submit).toHaveBeenCalledWith(
            "d1",
            expect.objectContaining({ decision: "denied" }),
          ),
        );
        await screen.findByText("Rejected");
      } else {
        click("Accept");
        await waitFor(() =>
          expect(submit).toHaveBeenCalledWith(
            "d1",
            expect.objectContaining({ decision: "approved" }),
          ),
        );
        await screen.findByText("Accepted");
      }
    },
  );

  it("supports keyboard navigation across diff mode controls and action buttons", () => {
    const onAccept = vi.fn();
    const onReject = vi.fn();
    render(
      <DraftReviewCard
        draft={{ kind: "code_diff", content: diff }}
        onAccept={onAccept}
        onReject={onReject}
      />,
    );
    const splitBtn = screen.getByRole("button", { name: "Split" });
    splitBtn.focus();
    expect(document.activeElement).toBe(splitBtn);
    fireEvent.click(splitBtn);
    expect(splitBtn.getAttribute("aria-pressed")).toBe("true");
    const acceptBtn = screen.getByRole("button", { name: "Accept" });
    acceptBtn.focus();
    expect(document.activeElement).toBe(acceptBtn);
    fireEvent.click(acceptBtn);
    expect(onAccept).toHaveBeenCalledOnce();
  });

  it("renders across all themes", async () => {
    await expectThemed(
      <DraftReviewCard draft={email} onAccept={() => {}} onReject={() => {}} />,
      "draft-review-card",
    );
  });
});
