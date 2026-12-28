import type { Meta, StoryObj } from "@storybook/react";
import { ApprovalCard } from "@avrel/ui/approval-card";
import { fn } from "@storybook/test";
import { longText, required, states } from "./fixtures";

const denied = required(states.edgeCases.hitlRequests["hitl_edge_denied"]);
const edited = required(states.edgeCases.hitlRequests["hitl_edge_edited"]);
const pr = required(states.prReview.hitlRequests["hitl_pr_push_fix"]);

const meta = {
  title: "Human-in-the-Loop/ApprovalCard",
  component: ApprovalCard,
  args: {
    request: {
      id: pr.id,
      tool_name: pr.toolName ?? "tool",
      title: pr.title,
      description: pr.description,
      args: pr.args ?? {},
      editable_fields: pr.editableFields,
    },
    onApprove: fn(),
    onDeny: fn(),
    allowDenialReason: true,
  },
} satisfies Meta<typeof ApprovalCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Approved: Story = { args: { decision: "approved" } };
export const Denied: Story = {
  args: {
    request: { id: denied.id, tool_name: denied.toolName ?? "db.delete", args: denied.args ?? {} },
    decision: "denied",
  },
};
export const Edited: Story = {
  args: {
    request: {
      id: edited.id,
      tool_name: edited.toolName ?? "email.send",
      args: edited.editedArgs ?? {},
      editable_fields: edited.editableFields,
    },
    decision: "approved",
  },
};
export const Expired: Story = {
  args: { request: { ...meta.args.request, expires_at: pr.expiresAt }, decision: "expired" },
};
export const Submitting: Story = { args: { submissionState: "submitting" } };
export const ErrorState: Story = {
  args: { submissionState: "error", error: "The response could not be sent. Try again." },
};
export const Disabled: Story = { args: { disabled: true } };
export const Modal: Story = { args: { presentation: "modal" } };
export const EmptyArguments: Story = { args: { request: { tool_name: "cache.clear", args: {} } } };
export const Overflow: Story = {
  args: {
    request: {
      tool_name: "report.publish",
      title: "Publish a long report?",
      description: longText,
      args: { report: longText },
    },
  },
};
