import { within, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { event } from "../../../tests/connected-helpers.js";
import { expectAccessible } from "../../../tests/helpers.js";
import { createUser, expectThemed, renderConnected } from "../../../tests/phase4-helpers.js";
import { ConnectedInlineFormCard } from "./connected.js";
import {
  InlineFormCard,
  validateForm,
  validateFormField,
  type AvrelJsonSchemaSubset,
} from "./index.js";

const schema: AvrelJsonSchemaSubset = {
  type: "object",
  title: "Booking details",
  properties: {
    email: {
      type: "string",
      title: "Email",
      format: "email",
      description: "Used for confirmation",
    },
    seats: { type: "integer", title: "Seats", minimum: 1, maximum: 5, default: 2 },
    room: { type: "string", title: "Room", enum: ["Small", "Large"] },
    notify: { type: "boolean", title: "Notify attendees" },
    extras: {
      type: "array",
      title: "Extras",
      items: { type: "string", enum: ["Coffee", "Projector"] },
    },
    guests: { type: "array", title: "Guests", items: { type: "string" } },
  },
  required: ["email", "room"],
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

describe("InlineFormCard", () => {
  it("links validation errors to fields and focuses the first invalid field", async () => {
    const onSubmit = vi.fn();
    render(<InlineFormCard schema={schema} onSubmit={onSubmit} />);
    await expectAccessible();
    click("Submit");
    const email = screen.getByRole("textbox", { name: /Email/ });
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-required")).toBe("true");
    const descriptions = email
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(descriptions).toEqual(["Used for confirmation", "Email is required."]);
    change(email, "ada@example.com");
    expect(email.getAttribute("aria-invalid")).toBe("false");
    expect(onSubmit).not.toHaveBeenCalled();
    await expectAccessible();
  });

  it("submits all supported field types with converted values", async () => {
    const user = createUser();
    const onSubmit = vi.fn();
    const onValuesChange = vi.fn();
    render(<InlineFormCard schema={schema} onSubmit={onSubmit} onValuesChange={onValuesChange} />);
    change(screen.getByLabelText(/Email/), "ada@example.com");
    change(screen.getByLabelText(/Seats/), "4");
    const room = screen.getByRole("group", { name: /Room/ });
    const large = within(room).getByRole("radio", { name: "Large" });
    await user.click(large);
    expect(
      (large as HTMLInputElement).checked || large.getAttribute("aria-checked") === "true",
    ).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: "Notify attendees" }));
    await user.click(screen.getByRole("checkbox", { name: "Coffee" }));
    click("Add Guests item");
    change(screen.getByLabelText("Guests item 1"), "Grace");
    click("Add Guests item");
    click("Remove Guests item 2");
    click("Submit");
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        email: "ada@example.com",
        seats: 4,
        room: "Large",
        notify: true,
        extras: ["Coffee"],
        guests: ["Grace"],
      }),
    );
    expect(onValuesChange).toHaveBeenCalled();
    expect(await screen.findByText("Submitted")).toBeDefined();
    expect(screen.getByText("Yes")).toBeDefined();
    await expectAccessible();
  });

  it("retains values after a failed submission and retries", async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error("Server error"))
      .mockResolvedValueOnce(undefined);
    render(
      <InlineFormCard
        schema={schema}
        initialValues={{ email: "ada@example.com", room: "Small" }}
        onSubmit={onSubmit}
      />,
    );
    click("Submit");
    expect((await screen.findByRole("alert")).textContent).toBe("Server error");
    expect((screen.getByLabelText(/Email/) as HTMLInputElement).value).toBe("ada@example.com");
    click("Submit");
    await screen.findByText("Submitted");
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("validates constraints and ignores unknown fields", () => {
    const check = (field: Parameters<typeof validateFormField>[1], value: unknown) =>
      validateFormField("field", field, value, true);
    expect(check({ type: "string", minLength: 3 }, "ab").error).toBeDefined();
    expect(check({ type: "string", maxLength: 3 }, "abcd").error).toBeDefined();
    expect(check({ type: "string", pattern: "^[A-Z]+$" }, "abc").error).toBeDefined();
    expect(check({ type: "string", pattern: "[" }, "abc").error).toContain("invalid");
    expect(check({ type: "string", format: "email" }, "bad").error).toBeDefined();
    expect(check({ type: "string", format: "uri" }, "javascript:alert(1)").error).toBe(
      "Enter a safe URI.",
    );
    expect(check({ type: "string", format: "uri" }, "https://example.com").error).toBeUndefined();
    expect(check({ type: "string", format: "date" }, "2026-02-30").error).toBeDefined();
    expect(check({ type: "string", format: "date" }, "2028-02-29").error).toBeUndefined();
    expect(check({ type: "integer" }, "1.5").error).toBeDefined();
    expect(check({ type: "number", maximum: 5 }, "6").error).toBeDefined();
    expect(check({ type: "boolean" }, "yes").error).toBeDefined();
    expect(check({ type: "array" }, [""]).error).toBeDefined();
    const result = validateForm(
      { properties: { name: { type: "string" } } },
      JSON.parse('{"name":"Ada","__proto__":{"polluted":true},"unknown":1}') as Record<
        string,
        unknown
      >,
    );
    expect(result.values).toEqual({ name: "Ada" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("handles disabled, expired, and modal forms", async () => {
    const { rerender } = render(<InlineFormCard schema={schema} onSubmit={() => {}} disabled />);
    expect((screen.getByLabelText(/Email/) as HTMLInputElement).disabled).toBe(true);
    rerender(
      <InlineFormCard schema={schema} onSubmit={() => {}} expiresAt="2020-01-01T00:00:00Z" />,
    );
    expect(screen.getByText("This form has expired.")).toBeDefined();
    rerender(
      <InlineFormCard key="modal" schema={schema} onSubmit={() => {}} presentation="modal" />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Booking details" });
    expect(dialog.closest("[data-avrel-portal-root]")?.parentElement).toBe(document.body);
  });

  it("submits connected form answers", async () => {
    const { transport } = renderConnected(
      [
        event("hitl.question_request", 2, {
          request_id: "f1",
          kind: "form",
          title: "Contact",
          schema: {
            type: "object",
            title: "Contact",
            properties: { name: { type: "string", title: "Name" } },
            required: ["name"],
          },
        }),
      ],
      <ConnectedInlineFormCard />,
    );
    const submit = vi
      .spyOn(transport, "submitHitl")
      .mockResolvedValue({ status: 200, conflict: false, body: null });
    change(screen.getByLabelText(/Name/), "Ada");
    click("Submit");
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(
        "f1",
        expect.objectContaining({ decision: "answered", answers: { name: "Ada" } }),
      ),
    );
    await screen.findByText("Submitted");
  });

  it("renders across all themes", async () => {
    await expectThemed(<InlineFormCard schema={schema} onSubmit={() => {}} />, "inline-form-card");
  });
});
