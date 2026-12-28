import type { Meta, StoryObj } from "@storybook/react";
import { ToolCallCard, type AvrelToolCall } from "@avrel/ui/tool-call-card";
import type { ToolCallState } from "@avrel/adapters";
import { fixtures, longText, required, snapshot, states } from "./fixtures";

function map(call: ToolCallState): AvrelToolCall {
  return {
    id: call.id,
    name: call.name,
    status: call.status,
    args: call.args,
    argsText: call.argsText,
    argsState: call.argsState,
    output: call.output,
    durationMs: call.durationMs,
  };
}

const meta = {
  title: "Execution/ToolCallCard",
  component: ToolCallCard,
  args: { call: map(required(states.prReview.toolCalls["call_diff"])), defaultExpanded: true },
} satisfies Meta<typeof ToolCallCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const StreamingArguments: Story = {
  args: { call: map(required(snapshot(fixtures.prReview, 8).toolCalls["call_diff"])) },
};
export const Running: Story = {
  args: { call: map(required(snapshot(fixtures.prReview, 12).toolCalls["call_tests"])) },
};
export const MalformedJson: Story = {
  args: { call: map(required(states.edgeCases.toolCalls["call_bad"])) },
};
export const ToolError: Story = {
  args: { call: map(required(states.incident.toolCalls["call_logs"])) },
};
export const ErrorRecovery: Story = {
  render: (args) => (
    <div className="storybook-stack">
      <ToolCallCard {...args} call={map(required(states.incident.toolCalls["call_logs"]))} />
      <ToolCallCard {...args} call={map(required(states.incident.toolCalls["call_logs_retry"]))} />
    </div>
  ),
};
export const RedactedSecrets: Story = {
  args: {
    call: {
      name: "api.request",
      status: "done",
      args: { endpoint: "/v1/items", api_key: "example-secret-value" },
      output: { token: "example-token-value", result: "ok" },
      durationMs: 120,
    },
  },
};
export const Empty: Story = { args: { call: { name: "system.ping", status: "done" } } };
export const Overflow: Story = {
  args: {
    call: {
      name: "report.generate_with_a_very_long_tool_name_".repeat(3),
      status: "done",
      args: { input: longText },
      output: { rows: Array.from({ length: 30 }, (_, i) => ({ index: i, value: "Result " + i })) },
    },
  },
};
