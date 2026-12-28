import type { Meta, StoryObj } from "@storybook/react";
import { ReasoningBlock, type ReasoningBlockProps } from "@avrel/ui/reasoning-block";
import { useEffect, useState } from "react";
import { fixtures, longText, snapshot, states } from "./fixtures";

const meta = {
  title: "Execution/ReasoningBlock",
  component: ReasoningBlock,
  args: {
    content: "Reviewing PR #482. I'll inspect the diff, run the test suite, then propose fixes.",
    durationMs: 1840,
    defaultOpen: true,
  },
} satisfies Meta<typeof ReasoningBlock>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Collapsed: Story = { args: { defaultOpen: false } };

function Thinking(props: ReasoningBlockProps) {
  const [count, setCount] = useState(2);
  useEffect(() => {
    if (count >= 6) return;
    const id = setTimeout(() => setCount((c) => c + 1), 700);
    return () => clearTimeout(id);
  }, [count]);
  const block = Object.values(snapshot(fixtures.prReview, count).reasoningBlocks)[0];
  return (
    <ReasoningBlock
      {...props}
      content={block?.text ?? ""}
      isThinking={count < 6}
      durationMs={block?.durationMs ?? null}
    />
  );
}
export const MidStream: Story = { render: (args) => <Thinking {...args} /> };
export const Cancelled: Story = {
  args: {
    content: Object.values(states.edgeCases.reasoningBlocks)[0]?.text ?? "",
    isThinking: false,
    durationMs: null,
  },
};
export const Empty: Story = { args: { content: "" } };
export const Overflow: Story = { args: { content: longText } };
