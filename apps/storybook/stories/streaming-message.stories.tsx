import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "@avrel/ui/primitives";
import { StreamingMessage, type StreamingMessageProps } from "@avrel/ui/streaming-message";
import { useEffect, useState } from "react";
import { citations, fixtures, longText, states } from "./fixtures";

const meta = {
  title: "Chat & Streaming/StreamingMessage",
  component: StreamingMessage,
  args: {
    content:
      "## Review complete\n\nThe proposed change is **safe to merge**. See the notes below.\n\n- All tests pass\n- No public API changes",
  },
} satisfies Meta<typeof StreamingMessage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

function Streaming(props: StreamingMessageProps) {
  const full =
    "Streaming tokens arrive one at a time while the agent writes its response. You can pause, resume, or restart this example.";
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(true);
  const words = full.split(" ");
  useEffect(() => {
    if (!playing || count >= words.length) return;
    const id = setTimeout(() => setCount((c) => c + 1), 150);
    return () => clearTimeout(id);
  }, [playing, count, words.length]);
  return (
    <div className="storybook-stack">
      <StreamingMessage
        {...props}
        content={words.slice(0, count).join(" ")}
        isStreaming={count < words.length}
      />
      <div className="storybook-controls">
        <Button onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Resume"}</Button>
        <Button
          onClick={() => {
            setCount(0);
            setPlaying(true);
          }}
        >
          Restart
        </Button>
      </div>
    </div>
  );
}
export const MidStream: Story = { render: (args) => <Streaming {...args} /> };
export const WithCitations: Story = {
  args: {
    content:
      Object.values(states.deepResearch.messages).find((m) => m.role === "assistant")?.content ??
      "",
    citations,
  },
};
export const CodeAndTables: Story = {
  args: {
    content: [
      "```typescript",
      'const greeting: string = "Hello, Avrel";',
      "console.log(greeting);",
      "```",
      "",
      "| Transport | Direction |",
      "| --- | --- |",
      "| SSE | Server to client |",
      "| WebSocket | Bidirectional |",
    ].join("\n"),
  },
};
export const OpenCodeFence: Story = {
  args: { content: "```typescript\nconst pending = true;", isStreaming: true },
};
export const Cancelled: Story = {
  args: {
    content:
      Object.values(states.edgeCases.messages).find((m) =>
        m.content.startsWith("Starting the long"),
      )?.content ?? "",
    isStreaming: false,
  },
};
export const ErrorState: Story = {
  args: {
    content: fixtures.edgeCases.length ? "Fetching results..." : "",
    error: "The upstream service is unavailable.",
  },
};
export const Empty: Story = { args: { content: "" } };
export const Overflow: Story = { args: { content: longText } };
export const SanitizedHtml: Story = {
  args: { content: "Safe text. <script>alert('x')</script> [Unsafe link](javascript:alert(1))" },
};
