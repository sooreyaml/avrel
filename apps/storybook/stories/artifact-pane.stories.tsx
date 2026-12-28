import type { Meta, StoryObj } from "@storybook/react";
import { ArtifactPane, type AvrelArtifact, type ArtifactPaneProps } from "@avrel/ui/artifact-pane";
import { Button } from "@avrel/ui/primitives";
import { useState } from "react";
import { fixtures, longText, snapshot, states } from "./fixtures";

const artifacts: AvrelArtifact[] = [
  ...Object.values(states.prReview.artifacts),
  ...Object.values(states.deepResearch.artifacts),
  ...Object.values(states.edgeCases.artifacts),
];

const meta = {
  title: "Surfaces & Theme/ArtifactPane",
  component: ArtifactPane,
  args: { artifacts },
} satisfies Meta<typeof ArtifactPane>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Markdown: Story = {
  args: { artifacts: Object.values(states.deepResearch.artifacts) },
};
export const Code: Story = {
  args: { artifacts: Object.values(states.edgeCases.artifacts).filter((a) => a.kind === "code") },
};
export const SandboxedHtml: Story = {
  args: {
    artifacts: [
      {
        id: "html",
        kind: "html",
        title: "Sandboxed preview",
        content: "<h1>Preview</h1><p>This HTML runs in an isolated sandbox.</p>",
        status: "complete",
      },
    ],
  },
};

function Streaming(props: ArtifactPaneProps) {
  const [count, setCount] = useState(15);
  return (
    <div className="storybook-stack">
      <ArtifactPane
        {...props}
        artifacts={Object.values(snapshot(fixtures.prReview, count).artifacts)}
      />
      <div className="storybook-controls">
        <Button disabled={count >= fixtures.prReview.length} onClick={() => setCount((c) => c + 1)}>
          Next event
        </Button>
        <Button onClick={() => setCount(15)}>Reset</Button>
      </div>
    </div>
  );
}
export const MidStream: Story = { render: (args) => <Streaming {...args} /> };
export const Empty: Story = { args: { artifacts: [] } };
export const ErrorState: Story = { args: { error: "Unable to load this artifact." } };
export const Closed: Story = { args: { open: false } };
export const Overflow: Story = {
  args: {
    artifacts: Array.from({ length: 8 }, (_, i) => ({
      id: "long-" + i,
      kind: "code" as const,
      title: "Very long artifact title " + (i + 1),
      language: "text",
      content: longText,
      status: "complete" as const,
    })),
  },
};
