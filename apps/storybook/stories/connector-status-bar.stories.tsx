import type { Meta, StoryObj } from "@storybook/react";
import { ConnectorStatusBar, type ConnectorStatusBarProps } from "@avrel/ui/connector-status-bar";
import { fn } from "@storybook/test";
import { useState } from "react";
import { required, states } from "./fixtures";

const meta = {
  title: "Surfaces & Theme/ConnectorStatusBar",
  component: ConnectorStatusBar,
  args: {
    transportStatus: "connected",
    transportKind: "sse",
    connectors: required(states.prReview.runs["run_pr_review_001"]).connectors,
    latencyMs: 42,
    onReconnect: fn(),
  },
} satisfies Meta<typeof ConnectorStatusBar>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const WebSocket: Story = { args: { transportKind: "ws" } };
export const Connecting: Story = { args: { transportStatus: "connecting" } };
export const Reconnecting: Story = {
  args: { transportStatus: "reconnecting", reconnectAttempt: 2 },
};
export const Stalled: Story = { args: { transportStatus: "degraded" } };

function Offline(props: ConnectorStatusBarProps) {
  const [connected, setConnected] = useState(false);
  return (
    <ConnectorStatusBar
      {...props}
      transportStatus={connected ? "connected" : "offline"}
      onReconnect={() => {
        props.onReconnect?.();
        setConnected(true);
      }}
    />
  );
}
export const OfflineAndRecover: Story = { render: (args) => <Offline {...args} /> };
export const Empty: Story = { args: { connectors: [] } };
export const Overflow: Story = {
  args: {
    connectors: Array.from({ length: 12 }, (_, i) => ({
      id: "connector-" + i,
      name: "Connector " + (i + 1) + " " + "integration_".repeat(6),
      status: i % 2 === 0 ? ("connected" as const) : ("offline" as const),
    })),
  },
};
