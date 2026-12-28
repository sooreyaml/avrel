import type { Meta, StoryObj } from "@storybook/react";
import {
  MessageThread,
  type AvrelMessage,
  type MessageThreadProps,
} from "@avrel/ui/message-thread";
import { Button } from "@avrel/ui/primitives";
import { useEffect, useState } from "react";
import { citations, fixtures, longText, snapshot, states } from "./fixtures";

const messages: AvrelMessage[] = [
  { id: "u1", role: "user", content: "Can you review the retry logic?" },
  {
    id: "a1",
    role: "assistant",
    content: "Yes. The backoff grows without a limit; I recommend capping it at 30 seconds.",
  },
];

const meta = {
  title: "Chat & Streaming/MessageThread",
  component: MessageThread,
  args: { messages },
} satisfies Meta<typeof MessageThread>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { messages: [] } };
export const Loading: Story = { args: { messages: [], loading: true } };
export const Reconnecting: Story = {
  args: { connectionStatus: "reconnecting", onReconnect: () => undefined },
};
export const Stalled: Story = {
  args: { connectionStatus: "degraded", isStreaming: true, onReconnect: () => undefined },
};
export const ErrorState: Story = {
  args: { error: "Unable to load the conversation.", onRetry: () => undefined },
};
export const WithCitations: Story = {
  args: {
    messages: Object.values(states.deepResearch.messages).map((m) => ({ ...m, citations })),
  },
};
export const DuplicateAndOutOfOrderEvents: Story = {
  args: { messages: Object.values(states.edgeCases.messages) },
};
export const Overflow: Story = {
  args: { messages: [{ id: "long", role: "assistant", content: longText }] },
};

function Replay({ args }: { args: MessageThreadProps }) {
  const [count, setCount] = useState(27);
  const state = snapshot(fixtures.deepResearch, count);
  return (
    <div className="storybook-stack">
      <MessageThread
        {...args}
        messages={Object.values(state.messages)}
        isStreaming={count < fixtures.deepResearch.length}
      />
      <div className="storybook-controls">
        <Button
          disabled={count >= fixtures.deepResearch.length}
          onClick={() => setCount((c) => c + 1)}
        >
          Next token
        </Button>
        <Button onClick={() => setCount(27)}>Reset</Button>
      </div>
    </div>
  );
}
export const MidStream: Story = { render: (args) => <Replay args={args} /> };

const history: AvrelMessage[] = Array.from({ length: 1000 }, (_, i) => ({
  id: "history-" + i,
  role: i % 2 === 0 ? "user" : "assistant",
  content: "Message " + (i + 1) + ": reviewing the agent execution history.",
}));

function Stress(props: MessageThreadProps) {
  const [running, setRunning] = useState(true);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    let emitted = 0;
    const id = setInterval(() => {
      const target = Math.floor((performance.now() - started) / 10);
      const delta = target - emitted;
      if (delta > 0) {
        emitted = target;
        setCount((c) => c + delta);
      }
    }, 10);
    return () => clearInterval(id);
  }, [running]);
  const content = "token ".repeat(count);
  return (
    <div className="storybook-stack" data-testid="stress-story">
      <div className="storybook-controls">
        <Button onClick={() => setRunning((r) => !r)}>
          {running ? "Pause streaming" : "Resume streaming"}
        </Button>
        <Button onClick={() => setCount(0)}>Clear tokens</Button>
        <span className="storybook-status">1,000 messages · 100 tokens/sec · {count} tokens</span>
      </div>
      <MessageThread
        {...props}
        virtualize
        isStreaming={running}
        messages={[
          ...history,
          {
            id: "stress-live",
            role: "assistant",
            content,
            status: running ? "streaming" : "complete",
          },
        ]}
      />
    </div>
  );
}
export const StreamingStress100TokensPerSecond: Story = {
  name: "Streaming stress — 100 tokens/sec, 1,000 messages",
  render: (args) => <Stress {...args} />,
};
