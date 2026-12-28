import type { Meta, StoryObj } from "@storybook/react";
import { InlineFormCard } from "@avrel/ui/inline-form-card";
import { fn } from "@storybook/test";
import { longText, required, states } from "./fixtures";

const form = required(states.incident.hitlRequests["hitl_incident_form"]);
const meta = {
  title: "Human-in-the-Loop/InlineFormCard",
  component: InlineFormCard,
  args: { schema: required(form.schema), onSubmit: fn(), submitLabel: "Submit incident details" },
} satisfies Meta<typeof InlineFormCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Prefilled: Story = { args: { initialValues: form.answers ?? {} } };
export const Submitted: Story = {
  args: { submittedValues: form.answers ?? {}, submissionState: "resolved" },
};
export const Submitting: Story = {
  args: { initialValues: form.answers ?? {}, submissionState: "submitting" },
};
export const ErrorState: Story = {
  args: { submissionState: "error", error: "Unable to submit the form. Your values were kept." },
};
export const Expired: Story = { args: { expiresAt: "2026-01-01T00:00:00.000Z" } };
export const Disabled: Story = { args: { disabled: true } };
export const Modal: Story = { args: { presentation: "modal" } };
export const Empty: Story = { args: { schema: { type: "object", properties: {} } } };
export const Overflow: Story = {
  args: {
    schema: {
      type: "object",
      properties: Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          "field_" + i,
          { type: "string" as const, title: "Field " + (i + 1) + " " + "details_".repeat(8) },
        ]),
      ),
    },
    initialValues: { field_0: longText },
  },
};
