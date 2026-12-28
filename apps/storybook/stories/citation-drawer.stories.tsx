import type { Meta, StoryObj } from "@storybook/react";
import { CitationDrawer, type CitationDrawerProps } from "@avrel/ui/citation-drawer";
import { Button } from "@avrel/ui/primitives";
import { useState } from "react";
import { citations, longText } from "./fixtures";

const meta = {
  title: "Surfaces & Theme/CitationDrawer",
  component: CitationDrawer,
  args: { citations, open: false, onOpenChange: () => undefined },
} satisfies Meta<typeof CitationDrawer>;
export default meta;
type Story = StoryObj<typeof meta>;

function Interactive(props: CitationDrawerProps) {
  const [open, setOpen] = useState(props.open);
  return (
    <div className="storybook-stack">
      <div className="storybook-controls">
        <Button onClick={() => setOpen(true)}>View sources ({props.citations.length})</Button>
      </div>
      <CitationDrawer {...props} open={open} onOpenChange={setOpen} />
    </div>
  );
}
export const Default: Story = { render: (args) => <Interactive {...args} /> };
export const Open: Story = { args: { open: true }, render: (args) => <Interactive {...args} /> };
export const Empty: Story = {
  args: { citations: [], open: true },
  render: (args) => <Interactive {...args} />,
};
export const ErrorState: Story = {
  args: { open: true, error: "Unable to load sources." },
  render: (args) => <Interactive {...args} />,
};
export const UnsafeUrl: Story = {
  args: {
    open: true,
    citations: [
      {
        id: "unsafe",
        index: 1,
        title: "Unsafe source",
        sourceUrl: "javascript:alert(1)",
        snippet: "Unsafe links are not rendered as links.",
      },
    ],
  },
  render: (args) => <Interactive {...args} />,
};
export const Overflow: Story = {
  args: {
    open: true,
    citations: Array.from({ length: 15 }, (_, i) => ({
      id: "source-" + i,
      index: i + 1,
      title: "Source " + (i + 1) + " " + "reference_".repeat(12),
      sourceUrl: "https://example.com/source/" + i,
      snippet: longText,
    })),
  },
  render: (args) => <Interactive {...args} />,
};
