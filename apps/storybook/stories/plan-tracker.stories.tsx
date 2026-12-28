import type { Meta, StoryObj } from "@storybook/react";
import { PlanTracker, type PlanTrackerProps } from "@avrel/ui/plan-tracker";
import { Button } from "@avrel/ui/primitives";
import { useState } from "react";
import { fixtures, required, snapshot, states } from "./fixtures";

const meta = {
  title: "Execution/PlanTracker",
  component: PlanTracker,
  args: { steps: required(snapshot(fixtures.prReview, 11).plans["plan_pr"]).steps },
} satisfies Meta<typeof PlanTracker>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Completed: Story = {
  args: { steps: required(states.deepResearch.plans["plan_research"]).steps },
};
export const FailedAndSkipped: Story = {
  args: { steps: required(states.edgeCases.plans["plan_edge"]).steps },
};
export const Rail: Story = { args: { orientation: "rail" } };
export const Empty: Story = { args: { steps: [] } };
export const Overflow: Story = {
  args: {
    steps: Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      title: "Step " + (i + 1) + ": " + "inspect_a_very_long_resource_name_".repeat(3),
      status: i < 5 ? ("done" as const) : i === 5 ? ("active" as const) : ("pending" as const),
    })),
  },
};
function Interactive(props: PlanTrackerProps) {
  const [done, setDone] = useState(0);
  return (
    <div className="storybook-stack">
      <PlanTracker
        {...props}
        steps={props.steps.map((s, i) => ({
          ...s,
          status: i < done ? "done" : i === done ? "active" : "pending",
        }))}
      />
      <div className="storybook-controls">
        <Button disabled={done >= props.steps.length} onClick={() => setDone((d) => d + 1)}>
          Complete next step
        </Button>
        <Button onClick={() => setDone(0)}>Reset</Button>
      </div>
    </div>
  );
}
export const InteractiveProgress: Story = { render: (args) => <Interactive {...args} /> };
