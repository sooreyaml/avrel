import type { Meta, StoryObj } from "@storybook/react";
import {
  ThreadSidebar,
  type AvrelThreadSummary,
  type ThreadSidebarProps,
} from "@avrel/ui/thread-sidebar";
import { useState } from "react";
import { fn } from "@storybook/test";

const now = Date.parse("2026-12-27T12:00:00.000Z");
const threads: AvrelThreadSummary[] = [
  {
    id: "review",
    title: "Review pull request #482",
    updatedAt: "2026-12-27T11:00:00.000Z",
    status: "awaiting_input",
  },
  {
    id: "research",
    title: "Research streaming protocols",
    updatedAt: "2026-12-27T10:00:00.000Z",
    status: "running",
    unread: true,
  },
  {
    id: "incident",
    title: "Checkout incident triage",
    updatedAt: "2026-12-26T10:00:00.000Z",
    status: "error",
  },
  { id: "older", title: "Weekly planning", updatedAt: "2026-12-01T10:00:00.000Z", status: "idle" },
];

const meta = {
  title: "Chat & Streaming/ThreadSidebar",
  component: ThreadSidebar,
  args: { threads, activeId: "review", onSelect: fn(), onCreate: fn(), now, searchable: true },
} satisfies Meta<typeof ThreadSidebar>;
export default meta;
type Story = StoryObj<typeof meta>;

function Interactive(props: ThreadSidebarProps) {
  const [items, setItems] = useState<readonly AvrelThreadSummary[]>(props.threads);
  const [active, setActive] = useState(props.activeId);
  return (
    <ThreadSidebar
      {...props}
      threads={items}
      {...(active !== undefined ? { activeId: active } : {})}
      onSelect={(id) => {
        setActive(id);
        props.onSelect(id);
      }}
      onCreate={() => {
        const id = "new-" + (items.length + 1) + "-" + performance.now();
        setItems((s) => [{ id, title: "New conversation", updatedAt: now }, ...s]);
        setActive(id);
        props.onCreate();
      }}
      onDelete={(id) => setItems((s) => s.filter((t) => t.id !== id))}
    />
  );
}
export const Default: Story = { render: (args) => <Interactive {...args} /> };
export const Empty: Story = { args: { threads: [] }, render: (args) => <Interactive {...args} /> };
export const Loading: Story = { args: { loading: true } };
export const ErrorState: Story = {
  args: { error: "Unable to load conversations.", onRetry: fn() },
};
export const Collapsed: Story = { args: { defaultCollapsed: true } };
export const Overflow: Story = {
  args: {
    threads: Array.from({ length: 40 }, (_, i) => ({
      id: String(i),
      title: "Conversation " + (i + 1) + " " + "very-long-thread-title-".repeat(5),
      updatedAt: now,
    })),
  },
  render: (args) => <Interactive {...args} />,
};
