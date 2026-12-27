import type { Meta, StoryObj } from "@storybook/react";
import { ConnectedApprovalCard } from "@avrel/ui/approval-card/connected";
import { ConnectedArtifactPane } from "@avrel/ui/artifact-pane/connected";
import { ConnectedDraftReviewCard } from "@avrel/ui/draft-review-card/connected";
import { ConnectedMessageThread } from "@avrel/ui/message-thread/connected";
import { ConnectedPlanTracker } from "@avrel/ui/plan-tracker/connected";
import { ConnectedQuestionCard } from "@avrel/ui/question-card/connected";
import { ConnectedReasoningBlock } from "@avrel/ui/reasoning-block/connected";
import { ConnectedSubagentActivity } from "@avrel/ui/subagent-activity/connected";
import { ConnectedToolCallCard } from "@avrel/ui/tool-call-card/connected";
import { ConnectedFixture } from "./connected-fixture";
import { fixtures, states } from "./fixtures";

function EdgeCases() {
  const s = states.edgeCases;
  return (
    <ConnectedFixture events={fixtures.edgeCases}>
      <p className="storybook-status">
        Canonical edge-case fixture: {fixtures.edgeCases.length} events, {s.sequenceGaps.length}{" "}
        sequence gap(s).
      </p>
      <ConnectedMessageThread />
      {Object.keys(s.reasoningBlocks).map((id) => (
        <ConnectedReasoningBlock key={id} blockId={id} />
      ))}
      {Object.keys(s.toolCalls).map((id) => (
        <ConnectedToolCallCard key={id} callId={id} defaultExpanded />
      ))}
      {Object.keys(s.plans).map((id) => (
        <ConnectedPlanTracker key={id} planId={id} />
      ))}
      <ConnectedSubagentActivity />
      <ConnectedApprovalCard requestId="hitl_edge_denied" />
      <ConnectedDraftReviewCard requestId="hitl_edge_edited" />
      <ConnectedQuestionCard requestId="hitl_edge_expired" />
      <ConnectedArtifactPane />
    </ConnectedFixture>
  );
}

const meta = {
  title: "Fixtures/Edge cases",
  component: EdgeCases,
} satisfies Meta<typeof EdgeCases>;
export default meta;
type Story = StoryObj<typeof meta>;
export const CanonicalFixture: Story = {};
