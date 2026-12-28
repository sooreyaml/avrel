import type { Meta, StoryObj } from "@storybook/react";
import { Composer, type ComposerProps } from "@avrel/ui/composer";
import { useState } from "react";
import { fn } from "@storybook/test";
import { longText } from "./fixtures";

const meta = {
  title: "Chat & Streaming/Composer",
  component: Composer,
  args: { onSend: fn(), placeholder: "Ask the agent anything…" },
} satisfies Meta<typeof Composer>;
export default meta;
type Story = StoryObj<typeof meta>;

function Interactive(props: ComposerProps) {
  const [sent, setSent] = useState<string[]>([]);
  return (
    <div className="storybook-stack">
      <Composer
        {...props}
        onSend={async (payload) => {
          await props.onSend(payload);
          setSent((s) => [...s, payload.content]);
        }}
      />
      {sent.length > 0 ? (
        <p className="storybook-status" role="status">
          Sent: {sent[sent.length - 1]}
        </p>
      ) : null}
    </div>
  );
}
export const Default: Story = { render: (args) => <Interactive {...args} /> };
export const Running: Story = { args: { isRunning: true, onStop: fn() } };
export const Disabled: Story = { args: { disabled: true } };
export const ErrorState: Story = {
  args: {
    defaultValue: "Please retry this message.",
    error: "Message could not be sent. Your draft was kept.",
  },
};
export const Attachments: Story = {
  args: {
    attachments: [
      { id: "1", name: "review-notes.md", size: 2048, status: "ready" },
      { id: "2", name: "screenshot.png", size: 4096, status: "uploading" },
      { id: "3", name: "failed-upload.txt", size: 512, status: "error", error: "Upload failed" },
    ],
    onRemoveAttachment: fn(),
  },
};
export const Overflow: Story = { args: { defaultValue: longText } };
