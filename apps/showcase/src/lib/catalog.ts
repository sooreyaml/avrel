export const LAYERS = [
  "Chat & Streaming",
  "Execution",
  "Human-in-the-Loop",
  "Surfaces & Theme",
] as const;

export type Layer = (typeof LAYERS)[number];

export interface PropDoc {
  name: string;
  type: string;
  defaultValue: string;
  description: string;
}

export interface CatalogEntry {
  slug: ComponentSlug;
  name: string;
  layer: Layer;
  description: string;
  a11y: string;
  props: readonly PropDoc[];
}

export const COMPONENTS = [
  {
    slug: "streaming-message",
    name: "StreamingMessage",
    layer: "Chat & Streaming",
    description:
      "Render token-by-token Markdown, syntax-highlighted code blocks, and inline citations.",
    a11y: "Uses semantic landmarks, keyboard-focusable citation chips, and live-region updates without disrupting screen-reader focus.",
    props: [
      {
        name: "content",
        type: "string",
        defaultValue: '""',
        description: "Markdown text content streamed or completed by the agent.",
      },
      {
        name: "isStreaming",
        type: "boolean",
        defaultValue: "false",
        description: "Displays an animated caret and incremental token reveal while active.",
      },
      {
        name: "citations",
        type: "AvrelCitation[]",
        defaultValue: "[]",
        description: "Inline citation metadata mapped to [1], [2] markers in text.",
      },
      {
        name: "onCitationClick",
        type: "(citation) => void",
        defaultValue: "—",
        description: "Callback fired when a user activates an inline citation chip.",
      },
      {
        name: "error",
        type: "string | null",
        defaultValue: "null",
        description: "Displays an accessible inline error banner with optional retry.",
      },
    ],
  },
  {
    slug: "composer",
    name: "Composer",
    layer: "Chat & Streaming",
    description: "Auto-growing prompt input with slash commands, attachments, and stop control.",
    a11y: "Full keyboard navigation for slash menu (ArrowUp/Down, Enter, Escape) and accessible button labels.",
    props: [
      {
        name: "onSubmit",
        type: "(payload) => void",
        defaultValue: "—",
        description: "Called when the user submits a message with optional attachments.",
      },
      {
        name: "onStop",
        type: "() => void",
        defaultValue: "—",
        description: "Switches send button to a Stop control while a run is active.",
      },
      {
        name: "isStreaming",
        type: "boolean",
        defaultValue: "false",
        description: "Indicates whether the agent is currently streaming a reply.",
      },
      {
        name: "slashCommands",
        type: "SlashCommand[]",
        defaultValue: "[]",
        description: "Command suggestions triggered when typing '/'.",
      },
      {
        name: "placeholder",
        type: "string",
        defaultValue: '"Ask anything…"',
        description: "Placeholder text shown inside the textarea.",
      },
    ],
  },
  {
    slug: "message-thread",
    name: "MessageThread",
    layer: "Chat & Streaming",
    description:
      "Auto-scrolling conversation timeline with sticky bottom anchor and jump-to-latest pill.",
    a11y: "Renders an accessible log region with keyboard-reachable jump-to-bottom control when scrolled up.",
    props: [
      {
        name: "messages",
        type: "AvrelMessage[]",
        defaultValue: "[]",
        description: "Ordered list of user and assistant messages to display.",
      },
      {
        name: "renderAccessory",
        type: "(msg) => ReactNode",
        defaultValue: "—",
        description: "Optional slot for reasoning, tools, or HITL cards beneath a message.",
      },
      {
        name: "emptyState",
        type: "ReactNode",
        defaultValue: "—",
        description: "Content shown when the thread has no messages yet.",
      },
      {
        name: "error",
        type: "string | null",
        defaultValue: "null",
        description: "Optional thread-level error banner.",
      },
    ],
  },
  {
    slug: "thread-sidebar",
    name: "ThreadSidebar",
    layer: "Chat & Streaming",
    description: "Browse, search, rename, and switch between multi-turn agent conversations.",
    a11y: "Uses nav landmarks, aria-current for the active thread, and keyboard-accessible search input.",
    props: [
      {
        name: "threads",
        type: "AvrelThreadItem[]",
        defaultValue: "[]",
        description: "List of threads with title, timestamp, and running status.",
      },
      {
        name: "activeId",
        type: "string",
        defaultValue: "—",
        description: "Currently selected thread identifier.",
      },
      {
        name: "onSelect",
        type: "(id: string) => void",
        defaultValue: "—",
        description: "Called when a user selects a conversation.",
      },
      {
        name: "onNewThread",
        type: "() => void",
        defaultValue: "—",
        description: "Called when the New thread action is pressed.",
      },
    ],
  },
  {
    slug: "reasoning-block",
    name: "ReasoningBlock",
    layer: "Execution",
    description: "Collapsible chain-of-thought and compact tool-summary rows with elapsed timer.",
    a11y: "Built on a native disclosure button with aria-expanded and reduced-motion-safe shimmer.",
    props: [
      {
        name: "content",
        type: "string",
        defaultValue: '""',
        description: "Reasoning trace or step summary displayed when expanded.",
      },
      {
        name: "isThinking",
        type: "boolean",
        defaultValue: "false",
        description: "Shows live timer and subtle thinking shimmer while active.",
      },
      {
        name: "durationMs",
        type: "number | null",
        defaultValue: "null",
        description: "Final thinking duration in milliseconds.",
      },
      {
        name: "toolCount",
        type: "number",
        defaultValue: "—",
        description: "Formats compact 'Used N tools · Xs' summary rows.",
      },
      {
        name: "autoCollapseOnComplete",
        type: "boolean",
        defaultValue: "true",
        description: "Automatically collapses once the agent starts answering.",
      },
    ],
  },
  {
    slug: "tool-call-card",
    name: "ToolCallCard",
    layer: "Execution",
    description:
      "Inspect tool arguments, results, and errors with Request/Response JSON tabs and secret redaction.",
    a11y: "Keyboard-navigable JSON tree (ArrowLeft/Right) and tablist switching between All, Request, and Response.",
    props: [
      {
        name: "call",
        type: "AvrelToolCall",
        defaultValue: "—",
        description: "Tool call payload including name, status, args, output, and duration.",
      },
      {
        name: "defaultExpanded",
        type: "boolean",
        defaultValue: "false",
        description: "Whether the card starts expanded.",
      },
      {
        name: "defaultView",
        type: '"all" | "request" | "response"',
        defaultValue: '"all"',
        description: "Initial payload tab when tool output is present.",
      },
      {
        name: "redactKeys",
        type: "readonly string[]",
        defaultValue: "[]",
        description: "Case-insensitive keys masked with [REDACTED] in view and copy.",
      },
    ],
  },
  {
    slug: "plan-tracker",
    name: "PlanTracker",
    layer: "Execution",
    description:
      "Track multi-step execution progress with aligned step indicators and completion bar.",
    a11y: "Uses an ordered list with explicit status text and progressbar semantics.",
    props: [
      {
        name: "title",
        type: "string",
        defaultValue: '"Plan"',
        description: "Heading for the plan panel.",
      },
      {
        name: "steps",
        type: "AvrelPlanStep[]",
        defaultValue: "[]",
        description: "Ordered steps with id, title, status, and optional detail.",
      },
      {
        name: "orientation",
        type: '"rail" | "inline"',
        defaultValue: '"rail"',
        description: "Vertical rail timeline or horizontal inline layout.",
      },
    ],
  },
  {
    slug: "subagent-activity",
    name: "SubagentActivity",
    layer: "Execution",
    description: "Follow delegated subagents, their status, and completed summaries in real time.",
    a11y: "Each subagent item exposes clear status badges and accessible disclosure panels.",
    props: [
      {
        name: "agents",
        type: "AvrelSubagent[]",
        defaultValue: "[]",
        description: "Active and completed delegated subagents.",
      },
      { name: "title", type: "string", defaultValue: '"Subagents"', description: "Panel heading." },
    ],
  },
  {
    slug: "approval-card",
    name: "ApprovalCard",
    layer: "Human-in-the-Loop",
    description:
      "Gate sensitive actions so users can approve, edit arguments, or deny before execution.",
    a11y: "Uses alert/region semantics with clear focus order across Approve, Edit, and Deny controls.",
    props: [
      {
        name: "request",
        type: "AvrelApprovalRequest",
        defaultValue: "—",
        description: "Action title, tool name, arguments, and risk metadata.",
      },
      {
        name: "onApprove",
        type: "(editedArgs?) => void",
        defaultValue: "—",
        description: "Called when the user approves the action.",
      },
      {
        name: "onDeny",
        type: "(reason?: string) => void",
        defaultValue: "—",
        description: "Called when the user declines the action.",
      },
      {
        name: "status",
        type: '"pending" | "approved" | "denied"',
        defaultValue: '"pending"',
        description: "Current resolution state of the gate.",
      },
    ],
  },
  {
    slug: "question-card",
    name: "QuestionCard",
    layer: "Human-in-the-Loop",
    description: "Collect single-choice, multi-select, or stepped clarifying answers inline.",
    a11y: "Uses native radiogroup/checkbox fieldsets with keyboard selection and submit feedback.",
    props: [
      {
        name: "request",
        type: "AvrelQuestionRequest",
        defaultValue: "—",
        description: "Question prompt, kind (single/multi/stepped), and options.",
      },
      {
        name: "onSubmit",
        type: "(answers) => void",
        defaultValue: "—",
        description: "Called with structured answers when submitted.",
      },
    ],
  },
  {
    slug: "draft-review-card",
    name: "DraftReviewCard",
    layer: "Human-in-the-Loop",
    description:
      "Review and edit generated emails, messages, and syntax-highlighted Unified/Split code diffs.",
    a11y: "Diff tables expose semantic headers, screen-reader add/remove labels, and keyboard-scrollable regions.",
    props: [
      {
        name: "title",
        type: "string",
        defaultValue: '"Review draft"',
        description: "Header title for the review card.",
      },
      {
        name: "draft",
        type: "AvrelDraft",
        defaultValue: "—",
        description: "Draft payload of kind message, email, or diff.",
      },
      {
        name: "onApprove",
        type: "(edited) => void",
        defaultValue: "—",
        description: "Called when the user accepts the draft.",
      },
      {
        name: "onReject",
        type: "(reason?: string) => void",
        defaultValue: "—",
        description: "Called when the user rejects the draft.",
      },
    ],
  },
  {
    slug: "inline-form-card",
    name: "InlineFormCard",
    layer: "Human-in-the-Loop",
    description:
      "Collect validated structured inputs directly inside the thread from a JSON Schema.",
    a11y: "Associates every input with its label, description, and inline validation message via aria-describedby.",
    props: [
      {
        name: "schema",
        type: "JsonSchemaObject",
        defaultValue: "—",
        description: "JSON Schema describing fields, types, and required properties.",
      },
      { name: "title", type: "string", defaultValue: "—", description: "Form heading." },
      {
        name: "onSubmit",
        type: "(values) => void",
        defaultValue: "—",
        description: "Called with validated form values.",
      },
    ],
  },
  {
    slug: "artifact-pane",
    name: "ArtifactPane",
    layer: "Surfaces & Theme",
    description:
      "Inspect code, Markdown, syntax-highlighted diffs, and sandboxed HTML artifacts side by side.",
    a11y: "Provides keyboard-accessible tab switching, copy/download controls, and sandboxed iframe isolation.",
    props: [
      {
        name: "artifacts",
        type: "AvrelArtifact[]",
        defaultValue: "[]",
        description: "Artifacts to display across code, markdown, diff, and html kinds.",
      },
      {
        name: "activeId",
        type: "string",
        defaultValue: "—",
        description: "Currently active artifact id.",
      },
      {
        name: "resizable",
        type: "boolean",
        defaultValue: "true",
        description: "Enables drag-to-resize split pane on desktop.",
      },
    ],
  },
  {
    slug: "citation-drawer",
    name: "CitationDrawer",
    layer: "Surfaces & Theme",
    description: "Slide-over sources drawer showing quoted snippets and verified external links.",
    a11y: "Focus-trapped dialog with Escape to close and return-focus restoration.",
    props: [
      {
        name: "citations",
        type: "AvrelCitation[]",
        defaultValue: "[]",
        description: "Sources referenced in the assistant response.",
      },
      {
        name: "open",
        type: "boolean",
        defaultValue: "false",
        description: "Controls whether the drawer is open.",
      },
      {
        name: "activeId",
        type: "string",
        defaultValue: "—",
        description: "Highlights and scrolls to a specific citation.",
      },
      {
        name: "onOpenChange",
        type: "(open: boolean) => void",
        defaultValue: "—",
        description: "Called when the drawer requests open/close.",
      },
    ],
  },
  {
    slug: "connector-status-bar",
    name: "ConnectorStatusBar",
    layer: "Surfaces & Theme",
    description:
      "Surface live SSE/WebSocket transport health, reconnect attempts, and manual retry.",
    a11y: "Uses role='status' for live transport state announcements and accessible retry controls.",
    props: [
      {
        name: "status",
        type: "TransportStatus",
        defaultValue: '"open"',
        description: "Current connection status (open, reconnecting, degraded, error).",
      },
      {
        name: "onReconnect",
        type: "() => void",
        defaultValue: "—",
        description: "Triggered when the user clicks Reconnect.",
      },
    ],
  },
  {
    slug: "theme-provider",
    name: "ThemeProvider",
    layer: "Surfaces & Theme",
    description:
      "Switch between Minimal, Studio, and Terminal presets with light, dark, and custom token overrides.",
    a11y: "All six built-in preset/mode combinations are CI-verified to meet WCAG AA 4.5:1 text contrast.",
    props: [
      {
        name: "theme",
        type: '"minimal" | "studio" | "terminal"',
        defaultValue: '"minimal"',
        description: "Built-in design preset.",
      },
      {
        name: "mode",
        type: '"light" | "dark" | "system"',
        defaultValue: '"light"',
        description: "Color mode for the provider subtree or document.",
      },
      {
        name: "tokens",
        type: "Partial<Record<AvrelTokenName, string>>",
        defaultValue: "{}",
        description: "Runtime CSS custom property overrides.",
      },
      {
        name: "scope",
        type: '"subtree" | "document"',
        defaultValue: '"subtree"',
        description: "Applies theme attributes to wrapper or document root.",
      },
    ],
  },
] as const;

export type ComponentSlug = (typeof COMPONENTS)[number]["slug"];

export function findComponent(slug: string): CatalogEntry | undefined {
  return COMPONENTS.find((c) => c.slug === slug);
}

export function getAdjacentComponents(slug: string): {
  prev: CatalogEntry | null;
  next: CatalogEntry | null;
} {
  const index = COMPONENTS.findIndex((c) => c.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? COMPONENTS[index - 1]! : null,
    next: index < COMPONENTS.length - 1 ? COMPONENTS[index + 1]! : null,
  };
}
