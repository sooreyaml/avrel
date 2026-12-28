import type { Meta, StoryObj } from "@storybook/react";
import { DraftReviewCard } from "@avrel/ui/draft-review-card";
import { fn } from "@storybook/test";
import { longText, required, states } from "./fixtures";

const pr = required(states.prReview.hitlRequests["hitl_pr_push_fix"]);
const email = required(states.edgeCases.hitlRequests["hitl_edge_edited"]);

const meta = {
  title: "Human-in-the-Loop/DraftReviewCard",
  component: DraftReviewCard,
  args: {
    draft: required(pr.draft),
    title: "Review proposed fix",
    onAccept: fn(),
    onReject: fn(),
    editable: true,
  },
} satisfies Meta<typeof DraftReviewCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Email: Story = { args: { draft: required(email.draft), title: "Review email" } };
export const Accepted: Story = { args: { decision: "accepted" } };
export const Edited: Story = {
  args: {
    draft: { ...required(email.draft), subject: "Weekly status" },
    title: "Review email",
    decision: "accepted",
  },
};
export const Rejected: Story = { args: { decision: "rejected" } };
export const Expired: Story = { args: { decision: "expired" } };
export const Submitting: Story = { args: { submissionState: "submitting" } };
export const ErrorState: Story = {
  args: { submissionState: "error", error: "Unable to save the draft." },
};
export const ReadOnly: Story = { args: { editable: false, disabled: true } };
export const Modal: Story = { args: { presentation: "modal" } };
export const Empty: Story = {
  args: { draft: { kind: "message", content: "" }, title: "Empty draft" },
};
export const Overflow: Story = {
  args: { draft: { kind: "message", content: longText }, title: "Long draft" },
};
