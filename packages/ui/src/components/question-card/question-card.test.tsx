import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { createUser, expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedQuestionCard } from "./connected.js";
import { QuestionCard, type AvrelQuestionRequest } from "./index.js";

const options = [
  { id: "fast", label: "Fast", description: "Prioritize speed" },
  { id: "safe", label: "Safe" },
  { id: "cheap", label: "Cheap" },
];
const single: AvrelQuestionRequest = {
  kind: "single",
  title: "Deployment preference",
  questions: [{ id: "mode", prompt: "How should we deploy?", options, allow_other: true }],
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("QuestionCard", () => {
  it("validates required answers and focuses the invalid question", async () => {
    const onSubmit = vi.fn();
    const ref = createRef<HTMLElement>();
    render(<QuestionCard ref={ref} request={single} onSubmit={onSubmit} />);
    click("Submit");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Select an option.");
    const group = screen.getByRole("radiogroup", { name: "How should we deploy?" });
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(group.getAttribute("aria-describedby")).toBe(alert.id);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Fast/ }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(ref.current?.getAttribute("data-avrel-component")).toBe("question-card");
    await expectAccessible();
  });

  it("supports arrow-key selection for single choice", async () => {
    const user = createUser();
    const onSubmit = vi.fn();
    render(<QuestionCard request={single} onSubmit={onSubmit} />);
    const fast = screen.getByRole("radio", { name: /Fast/ });
    await user.click(fast);
    expect(fast.getAttribute("aria-checked")).toBe("true");
    act(() => fast.focus());
    fireEvent.keyDown(fast, { key: "ArrowDown" });
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Safe" }).getAttribute("aria-checked")).toBe("true"),
    );
    fireEvent.keyUp(screen.getByRole("radio", { name: "Safe" }), { key: "ArrowDown" });
    click("Submit");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ mode: "safe" }));
    expect(screen.getByText("Answered")).toBeDefined();
    expect(screen.getByText("Safe")).toBeDefined();
  });

  it("requires text for a custom answer", async () => {
    const user = createUser();
    const onSubmit = vi.fn();
    render(<QuestionCard request={single} onSubmit={onSubmit} />);
    await user.click(screen.getByRole("radio", { name: "Other" }));
    click("Submit");
    expect(screen.getByRole("alert").textContent).toBe("Enter your other answer.");
    fireEvent.change(screen.getByLabelText("Other answer"), { target: { value: "  Later  " } });
    click("Submit");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ mode: "Later" }));
  });

  it("supports multiple choices and arrow navigation between checkboxes", async () => {
    const user = createUser();
    const onSubmit = vi.fn();
    render(<QuestionCard request={{ ...single, kind: "multi" }} onSubmit={onSubmit} />);
    const fast = screen.getByRole("checkbox", { name: /Fast/ });
    const safe = screen.getByRole("checkbox", { name: "Safe" });
    const cheap = screen.getByRole("checkbox", { name: "Cheap" });
    act(() => fast.focus());
    fireEvent.keyDown(fast, { key: "ArrowDown" });
    expect(document.activeElement).toBe(safe);
    fireEvent.keyDown(safe, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Other" }));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(fast);
    await user.click(fast);
    await user.click(cheap);
    await expectAccessible();
    click("Submit");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ mode: ["fast", "cheap"] }));
  });

  it("moves through a stepped wizard while preserving answers", async () => {
    const user = createUser();
    const onSubmit = vi.fn();
    render(
      <QuestionCard
        request={{
          kind: "stepped",
          title: "Project setup",
          questions: [
            { id: "mode", prompt: "Choose a mode", kind: "single", options },
            { id: "notes", prompt: "Any notes?", kind: "text", required: false },
          ],
        }}
        onSubmit={onSubmit}
      />,
    );
    click("Next");
    expect(screen.getByRole("status").textContent).toBe("Step 1 of 2");
    await user.click(screen.getByRole("radio", { name: "Safe" }));
    click("Next");
    expect(screen.getByRole("status").textContent).toBe("Step 2 of 2");
    expect(document.activeElement?.tagName).toBe("LEGEND");
    click("Back");
    expect(screen.getByRole("radio", { name: "Safe" }).getAttribute("aria-checked")).toBe("true");
    click("Next");
    click("Submit");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ mode: "safe" }));
    expect(screen.getByText("No answer")).toBeDefined();
  });

  it("allows retry after failure and handles expired and empty requests", async () => {
    const user = createUser();
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error("Could not save"))
      .mockResolvedValueOnce(undefined);
    const { rerender } = render(<QuestionCard request={single} onSubmit={onSubmit} />);
    await user.click(screen.getByRole("radio", { name: "Safe" }));
    click("Submit");
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save");
    click("Submit");
    await screen.findByText("Answered");

    rerender(
      <QuestionCard
        key="expired"
        request={{ ...single, expires_at: "2020-01-01T00:00:00Z" }}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByText("This question has expired.")).toBeDefined();
    rerender(
      <QuestionCard key="empty" request={{ ...single, questions: [] }} onSubmit={onSubmit} />,
    );
    expect(screen.getByText("No questions to answer.")).toBeDefined();
  });

  it("submits connected answers and displays server resolutions", async () => {
    const user = createUser();
    const { store, transport } = renderConnected(
      [
        event("hitl.question_request", 2, {
          request_id: "q1",
          kind: "single",
          title: "Preference",
          questions: [{ id: "mode", prompt: "How should we deploy?", options }],
        }),
        event("hitl.question_request", 3, {
          request_id: "q2",
          kind: "stepped",
          title: "Follow up",
          questions: [{ id: "why", prompt: "Why?", kind: "text" }],
        }),
      ],
      <>
        <ConnectedQuestionCard requestId="q1" />
        <ConnectedQuestionCard requestId="q2" />
      </>,
    );
    const submit = vi
      .spyOn(transport, "submitHitl")
      .mockResolvedValue({ status: 200, conflict: false, body: null });
    await user.click(screen.getByRole("radio", { name: "Safe" }));
    const first = screen.getByRole("region", { name: "Preference" });
    fireEvent.submit(first.querySelector("form")!);
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(
        "q1",
        expect.objectContaining({ decision: "answered", answers: { mode: "safe" } }),
      ),
    );
    act(() => {
      store.applyEvent(
        event("hitl.response", 4, {
          request_id: "q2",
          decision: "answered",
          answers: { why: "Resolved elsewhere" },
        }),
      );
    });
    expect(screen.getByText("Resolved elsewhere")).toBeDefined();
  });

  it("renders a modal portal", async () => {
    render(<QuestionCard request={single} onSubmit={() => {}} presentation="modal" />);
    const dialog = await screen.findByRole("dialog", { name: "Deployment preference" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
    await expectAccessible();
  });

  it("renders across all themes", async () => {
    await expectThemed(<QuestionCard request={single} onSubmit={() => {}} />, "question-card");
  });
});
