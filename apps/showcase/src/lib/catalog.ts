export const LAYERS = [
  "Theme",
  "Chat & Streaming",
  "Execution",
  "Human-in-the-loop",
  "Rich Surfaces",
] as const;
export type Layer = (typeof LAYERS)[number];

export const COMPONENTS = [
  {
    slug: "theme-provider",
    name: "ThemeProvider",
    layer: "Theme",
    description: "Apply Minimal, Studio, or Terminal themes in light or dark mode.",
  },
  {
    slug: "streaming-message",
    name: "StreamingMessage",
    layer: "Chat & Streaming",
    description: "Render streaming Markdown, highlighted code, and inline citations safely.",
  },
  {
    slug: "message-thread",
    name: "MessageThread",
    layer: "Chat & Streaming",
    description:
      "Display conversations with automatic scrolling and virtualization for long histories.",
  },
  {
    slug: "composer",
    name: "Composer",
    layer: "Chat & Streaming",
    description: "Send messages and attachments, or stop a running agent.",
  },
  {
    slug: "thread-sidebar",
    name: "ThreadSidebar",
    layer: "Chat & Streaming",
    description: "Browse, search, create, and delete conversations.",
  },
  {
    slug: "reasoning-block",
    name: "ReasoningBlock",
    layer: "Execution",
    description: "Show an agent's reasoning while it works, then collapse it.",
  },
  {
    slug: "tool-call-card",
    name: "ToolCallCard",
    layer: "Execution",
    description: "Inspect tool arguments, results, and errors with secret redaction.",
  },
  {
    slug: "plan-tracker",
    name: "PlanTracker",
    layer: "Execution",
    description: "Track the steps and progress of an agent's plan.",
  },
  {
    slug: "subagent-activity",
    name: "SubagentActivity",
    layer: "Execution",
    description: "Follow nested subagents and the work they complete.",
  },
  {
    slug: "approval-card",
    name: "ApprovalCard",
    layer: "Human-in-the-loop",
    description: "Approve, edit, or deny an action before the agent continues.",
  },
  {
    slug: "question-card",
    name: "QuestionCard",
    layer: "Human-in-the-loop",
    description: "Answer single, multiple-choice, or stepped questions.",
  },
  {
    slug: "draft-review-card",
    name: "DraftReviewCard",
    layer: "Human-in-the-loop",
    description: "Review and edit drafts, emails, and code diffs.",
  },
  {
    slug: "inline-form-card",
    name: "InlineFormCard",
    layer: "Human-in-the-loop",
    description: "Collect structured information with a schema-driven form.",
  },
  {
    slug: "artifact-pane",
    name: "ArtifactPane",
    layer: "Rich Surfaces",
    description: "View code, Markdown, diffs, and sandboxed HTML artifacts.",
  },
  {
    slug: "citation-drawer",
    name: "CitationDrawer",
    layer: "Rich Surfaces",
    description: "Open the sources behind an agent's response.",
  },
  {
    slug: "connector-status-bar",
    name: "ConnectorStatusBar",
    layer: "Rich Surfaces",
    description: "Monitor connection health and reconnect when a stream drops.",
  },
] as const satisfies readonly { slug: string; name: string; layer: Layer; description: string }[];

export type ComponentSlug = (typeof COMPONENTS)[number]["slug"];
export type CatalogEntry = (typeof COMPONENTS)[number];

export function findComponent(slug: string): CatalogEntry | undefined {
  return COMPONENTS.find((c) => c.slug === slug);
}
