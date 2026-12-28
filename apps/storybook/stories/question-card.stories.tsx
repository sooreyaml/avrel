import type { Meta, StoryObj } from "@storybook/react";
import { QuestionCard, type AvrelQuestionRequest } from "@avrel/ui/question-card";
import type { HitlRequestState } from "@avrel/adapters";
import { fn } from "@storybook/test";
import { longText, required, states } from "./fixtures";

function request(h: HitlRequestState): AvrelQuestionRequest {
  return {
    id: h.id,
    kind: h.kind === "multi" || h.kind === "stepped" ? h.kind : "single",
    title: h.title ?? "Question",
    description: h.description,
    questions: h.questions,
  };
}
const single = required(states.incident.hitlRequests["hitl_incident_rollback"]);
const steps = required(states.incident.hitlRequests["hitl_incident_steps"]);
const expired = required(states.edgeCases.hitlRequests["hitl_edge_expired"]);

const meta = {
  title: "Human-in-the-Loop/QuestionCard",
  component: QuestionCard,
  args: { request: request(single), onSubmit: fn() },
} satisfies Meta<typeof QuestionCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const MultipleChoice: Story = { args: { request: request(expired) } };
export const SteppedWizard: Story = { args: { request: request(steps) } };
export const Answered: Story = {
  args: { request: request(steps), answers: steps.answers, submissionState: "resolved" },
};
export const Expired: Story = {
  args: { request: { ...request(expired), expires_at: expired.expiresAt } },
};
export const Submitting: Story = { args: { submissionState: "submitting" } };
export const ErrorState: Story = {
  args: { submissionState: "error", error: "Unable to submit your answer." },
};
export const Modal: Story = { args: { presentation: "modal" } };
export const Empty: Story = {
  args: { request: { kind: "single", title: "No questions", questions: [] } },
};
export const Overflow: Story = {
  args: {
    request: {
      kind: "single",
      title: "Choose a deployment target",
      description: longText,
      questions: [
        {
          id: "target",
          prompt: "Which target should receive this release?",
          kind: "single",
          options: Array.from({ length: 8 }, (_, i) => ({
            id: "t" + i,
            label: "Deployment target " + (i + 1) + " " + "region_".repeat(8),
          })),
        },
      ],
    },
  },
};
