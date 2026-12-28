import type { Meta, StoryObj } from "@storybook/react";
import { SubagentActivity, type AvrelSubagentNode } from "@avrel/ui/subagent-activity";
import { ConnectedSubagentActivity } from "@avrel/ui/subagent-activity/connected";
import { ConnectedFixture } from "./connected-fixture";
import { fixtures, states } from "./fixtures";

const nested: AvrelSubagentNode[] = Object.values(states.deepResearch.subagents).map((s) => ({
  id: s.id,
  name: s.name,
  status: s.status,
  child_run_id: s.childRunId,
  parent_run_id: s.runId,
  summary: s.summary,
}));

const meta = {
  title: "Execution/SubagentActivity",
  component: SubagentActivity,
  args: { subagents: nested, defaultExpandedIds: nested.map((n) => n.id) },
} satisfies Meta<typeof SubagentActivity>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const ThreeLevelNested: Story = {
  args: {
    subagents: nested.map((n, i) => ({
      ...n,
      status: i === 2 ? "running" : "running",
      summary: null,
    })),
  },
};
export const ConnectedReplay: Story = {
  render: () => (
    <ConnectedFixture events={fixtures.deepResearch} count={12}>
      <ConnectedSubagentActivity defaultExpandedIds={nested.map((n) => n.id)} />
    </ConnectedFixture>
  ),
};
export const Failed: Story = {
  args: {
    subagents: Object.values(states.edgeCases.subagents).map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
      summary: s.summary,
    })),
  },
};
export const Empty: Story = { args: { subagents: [] } };
export const Overflow: Story = {
  args: {
    subagents: Array.from({ length: 12 }, (_, i) => ({
      id: "agent-" + i,
      name: "Research agent " + (i + 1) + " " + "long_name_".repeat(12),
      status: "completed" as const,
      summary: "Collected and summarized a large set of source documents.",
    })),
  },
};
