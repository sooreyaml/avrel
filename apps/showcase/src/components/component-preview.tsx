"use client";

import { ApprovalCard } from "@avrel/ui/approval-card";
import { ArtifactPane } from "@avrel/ui/artifact-pane";
import { CitationDrawer } from "@avrel/ui/citation-drawer";
import { Composer } from "@avrel/ui/composer";
import { ConnectorStatusBar } from "@avrel/ui/connector-status-bar";
import { DraftReviewCard } from "@avrel/ui/draft-review-card";
import { InlineFormCard } from "@avrel/ui/inline-form-card";
import { MessageThread } from "@avrel/ui/message-thread";
import { PlanTracker } from "@avrel/ui/plan-tracker";
import { Button, Icon } from "@avrel/ui/primitives";
import { QuestionCard } from "@avrel/ui/question-card";
import { ReasoningBlock } from "@avrel/ui/reasoning-block";
import { StreamingMessage } from "@avrel/ui/streaming-message";
import { SubagentActivity } from "@avrel/ui/subagent-activity";
import { ThemeProvider } from "@avrel/ui/theme-provider";
import { ThreadSidebar } from "@avrel/ui/thread-sidebar";
import { ToolCallCard } from "@avrel/ui/tool-call-card";
import { useEffect, useState, useSyncExternalStore, type ComponentProps } from "react";
import type { ComponentSlug } from "../lib/catalog";

const citations = [
  {
    id: "preview-1",
    index: 1,
    title: "HTML Standard: Server-sent events",
    sourceUrl: "https://html.spec.whatwg.org/multipage/server-sent-events.html",
    snippet:
      "Server-sent events deliver a resumable stream of updates over HTTP with Last-Event-ID.",
  },
  {
    id: "preview-2",
    index: 2,
    title: "MDN: WebSockets API",
    sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API",
    snippet:
      "WebSockets provide full-duplex bidirectional communication over a persistent connection.",
  },
];

const RICH_STREAMING_MARKDOWN = [
  "### Resumable Streaming Summary",
  "",
  "Avrel streams token-by-token Markdown with inline citations [1] and full-duplex HITL replies over WebSockets [2].",
  "",
  "```ts",
  "export async function streamRun(threadId: string) {",
  "  const res = await fetch('/avrel/runs/' + threadId + '/stream');",
  "  return res.body?.getReader();",
  "}",
  "```",
  "",
  "- **Zero layout shift** while code blocks highlight incrementally",
  "- **Accessible citations** with keyboard focus restoration",
].join("\n");

const SAMPLE_DIFF = [
  "diff --git a/src/retry.ts b/src/retry.ts",
  "--- a/src/retry.ts",
  "+++ b/src/retry.ts",
  "@@ -1,5 +1,6 @@",
  " export function retryDelay(attempt: number): number {",
  "-  return 500 * 2 ** attempt;",
  "+  const capped = Math.min(30_000, 500 * 2 ** attempt);",
  "+  return Math.round(Math.random() * capped);",
  " }",
].join("\n");

const DEMO_COMMANDS = [
  { name: "summarize", description: "Summarize this conversation" },
  { name: "review", description: "Review the current changes" },
  { name: "search", description: "Search connected sources" },
];

export type PreviewState = "default" | "streaming" | "error";

export function ComponentPreview({
  slug,
  variant = "full",
  previewState = "default",
  replayKey = 0,
}: {
  slug: ComponentSlug;
  variant?: "mini" | "full";
  previewState?: PreviewState;
  replayKey?: number;
}) {
  const [notice, setNotice] = useState("");
  const [demoMode, setDemoMode] = useState<"light" | "dark" | "system">("light");
  const [demoDensity, setDemoDensity] = useState<"comfortable" | "compact">("comfortable");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("one");
  const streamKey = slug + ":" + variant + ":" + previewState + ":" + replayKey;
  const [previousStreamKey, setPreviousStreamKey] = useState(streamKey);
  const shouldStream =
    slug === "streaming-message" &&
    variant !== "mini" &&
    previewState !== "error" &&
    !(replayKey === 0 && previewState === "default");
  const [streamLen, setStreamLen] = useState(() =>
    shouldStream ? 0 : RICH_STREAMING_MARKDOWN.length,
  );
  if (streamKey !== previousStreamKey) {
    setPreviousStreamKey(streamKey);
    if (slug === "streaming-message" && variant !== "mini") {
      setStreamLen(shouldStream ? 0 : RICH_STREAMING_MARKDOWN.length);
    }
  }

  useEffect(() => {
    if (!shouldStream) return;
    const timer = window.setInterval(() => {
      setStreamLen((prev) => {
        const next = prev + 10;
        if (next >= RICH_STREAMING_MARKDOWN.length) {
          window.clearInterval(timer);
          return RICH_STREAMING_MARKDOWN.length;
        }
        return next;
      });
    }, 22);
    return () => window.clearInterval(timer);
  }, [shouldStream, streamKey]);

  const done = () => setNotice("Response recorded.");
  const isMini = variant === "mini";

  let content;
  switch (slug) {
    case "theme-provider":
      content = isMini ? (
        <div className="component-preview__theme-split">
          {(["light", "dark"] as const).map((m) => (
            <ThemeProvider
              key={m}
              theme="minimal"
              mode={m}
              density="compact"
              className="component-preview__theme-card"
            >
              <div className="component-preview__theme-card-head">
                <span>{m === "light" ? "Light" : "Dark"}</span>
              </div>
              <ToolCallCard
                call={{
                  id: "tp-" + m,
                  name: "read_diff",
                  status: "done",
                  args: { path: "src/ui.css" },
                  duration_ms: 84,
                }}
              />
              <Button
                variant="primary"
                size="sm"
                onClick={() => setNotice("Selected " + m + " mode.")}
              >
                Approve
              </Button>
            </ThemeProvider>
          ))}
        </div>
      ) : (
        <div className="component-preview__theme-demo">
          <div className="component-preview__theme-controls">
            <div className="avrel-segmented" role="tablist" aria-label="Theme mode">
              {(["light", "dark", "system"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={demoMode === m}
                  className="avrel-segmented__item"
                  onClick={() => setDemoMode(m)}
                >
                  {m === "light" ? "Light" : m === "dark" ? "Dark" : "System"}
                </button>
              ))}
            </div>
            <div className="avrel-segmented" role="tablist" aria-label="Density">
              {(["comfortable", "compact"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={demoDensity === d}
                  className="avrel-segmented__item"
                  onClick={() => setDemoDensity(d)}
                >
                  {d === "comfortable" ? "Comfortable" : "Compact"}
                </button>
              ))}
            </div>
          </div>
          <div className="component-preview__theme-split">
            {(["light", "dark"] as const).map((m) => (
              <ThemeProvider
                key={m}
                theme="minimal"
                mode={demoMode === "system" ? m : m}
                density={demoDensity}
                className="component-preview__theme-card"
              >
                <div className="component-preview__theme-card-head">
                  <span>{m === "light" ? "Minimal · Light" : "Minimal · Dark"}</span>
                  <span>{demoDensity}</span>
                </div>
                <ToolCallCard
                  call={{
                    id: "tp-full-" + m,
                    name: "read_diff",
                    status: "done",
                    args: { path: "packages/ui/src/themes/minimal.css" },
                    duration_ms: 92,
                  }}
                />
                <ApprovalCard
                  request={{
                    tool_name: "deploy_staging",
                    title: "Deploy staging build?",
                    description: "Push verified bundle to staging cluster.",
                    args: { target: "staging", sha: "a1b2c3d" },
                  }}
                  onApprove={() => setNotice("Approved in " + m + " preview.")}
                  onDeny={() => setNotice("Denied in " + m + " preview.")}
                />
                <Composer
                  slashCommands={DEMO_COMMANDS}
                  placeholder="Ask Avrel…"
                  onSend={({ content: text }) => setNotice("Sent (" + m + "): " + text)}
                />
              </ThemeProvider>
            ))}
          </div>
        </div>
      );
      break;
    case "streaming-message":
      content = isMini ? (
        <StreamingMessage
          content="Avrel streams **rich Markdown**, highlighted code, and clickable citations [1] [2]."
          citations={citations}
          isStreaming={false}
          onCitationClick={() => setOpen(true)}
        />
      ) : (
        <StreamingMessage
          content={RICH_STREAMING_MARKDOWN.slice(0, streamLen)}
          isStreaming={previewState === "streaming" || streamLen < RICH_STREAMING_MARKDOWN.length}
          citations={citations}
          error={
            previewState === "error"
              ? "Stream interrupted before completion (502 Bad Gateway)."
              : null
          }
          {...(previewState === "error" ? { onRetry: () => setNotice("Retrying stream…") } : {})}
          onCitationClick={() => setOpen(true)}
        />
      );
      break;
    case "message-thread":
      content = (
        <MessageThread
          messages={
            isMini
              ? [
                  { id: "1", role: "user", content: "What changed in Avrel v1?" },
                  {
                    id: "2",
                    role: "assistant",
                    content:
                      "Added **resumable SSE/WS streaming**, Request/Response tool tabs, and customizable theming.",
                  },
                ]
              : [
                  { id: "0", role: "user", content: "Can you give me an overview of Avrel?" },
                  {
                    id: "0a",
                    role: "assistant",
                    content:
                      "Avrel is a set of accessible React components for building agent interfaces. Each component works on its own and shares the same theme.",
                  },
                  { id: "1", role: "user", content: "What changed in Avrel v1?" },
                  {
                    id: "2",
                    role: "assistant",
                    content:
                      "Added **resumable SSE/WS streaming**, Request/Response tool tabs, and customizable theming.",
                  },
                  { id: "3", role: "user", content: "Does it support approvals?" },
                  {
                    id: "4",
                    role: "assistant",
                    content:
                      "Yes. **ApprovalCard** shows the proposed action and lets people approve it or deny it with a reason.",
                  },
                ]
          }
        />
      );
      break;
    case "composer":
      content = <ComposerPreview key={replayKey} onNotice={setNotice} />;
      break;
    case "thread-sidebar":
      content = (
        <ThreadSidebar
          threads={[
            { id: "one", title: "Review PR #482", status: "awaiting_input" },
            { id: "two", title: "Research streaming protocols", status: "running" },
            { id: "three", title: "Checkout incident triage", status: "idle" },
          ]}
          activeId={active}
          onSelect={setActive}
          onCreate={() => setNotice("New conversation requested.")}
          onDelete={(id) => setNotice("Delete requested for conversation " + id + ".")}
        />
      );
      break;
    case "reasoning-block":
      content = (
        <ReasoningBlock
          title="Agent reasoning"
          content="Inspected changed files, checked retry backoff bounds, and verified unit tests before drafting a patch."
          toolCount={4}
          defaultOpen={!isMini}
          isThinking={previewState === "streaming"}
          durationMs={2400}
        />
      );
      break;
    case "tool-call-card":
      content = (
        <ToolCallCard
          defaultExpanded={!isMini}
          defaultView="request"
          call={{
            name: "github.get_diff",
            status:
              previewState === "error"
                ? "error"
                : previewState === "streaming"
                  ? "running"
                  : "done",
            args: { repo: "sooreyaml/avrel", pull_number: 482 },
            output:
              previewState === "error"
                ? undefined
                : { files_changed: 3, additions: 41, deletions: 7 },
            error: previewState === "error" ? "GitHub API rate limit exceeded." : null,
            durationMs: previewState === "streaming" ? null : 310,
          }}
          onRetry={() => setNotice("Retrying tool call…")}
        />
      );
      break;
    case "plan-tracker":
      content = (
        <PlanTracker
          title="Review pull request #482"
          steps={
            isMini
              ? [
                  { id: "1", title: "Fetch pull request diff", status: "done" },
                  { id: "2", title: "Run test suite", status: "active" },
                  { id: "3", title: "Draft review comment", status: "pending" },
                ]
              : [
                  {
                    id: "1",
                    title: "Fetch pull request diff",
                    status: "done",
                    detail: "12 files changed across 3 packages",
                  },
                  {
                    id: "2",
                    title: "Check CI status",
                    status: "done",
                    detail: "Lint, typecheck, and unit tests passed",
                  },
                  {
                    id: "3",
                    title: "Run end-to-end suite",
                    status: "active",
                    detail: "Playwright Chromium, desktop and mobile",
                  },
                  {
                    id: "4",
                    title: "Audit accessibility",
                    status: "skipped",
                    detail: "Covered by the nightly axe run",
                  },
                  { id: "5", title: "Draft review comment", status: "pending" },
                  { id: "6", title: "Request approval to merge", status: "pending" },
                ]
          }
        />
      );
      break;
    case "subagent-activity":
      content = (
        <SubagentActivity
          defaultExpandedIds={["web"]}
          subagents={[
            {
              id: "web",
              name: "Web researcher",
              status: "running",
              toolCount: 3,
              children: [
                {
                  id: "extract",
                  name: "Snippet extractor",
                  status: "completed",
                  toolCount: 2,
                  summary: "Extracted two verified passages.",
                },
              ],
            },
          ]}
        />
      );
      break;
    case "approval-card":
      content = (
        <ApprovalCard
          request={{
            tool_name: "github.push_commit",
            title: "Push suggested fix?",
            description: "Applies the retry backoff patch to PR #482.",
            args: { branch: "fix/retry-backoff", message: "fix: cap retry backoff" },
            editable_fields: ["message"],
          }}
          onApprove={done}
          onDeny={() => setNotice("Action denied.")}
        />
      );
      break;
    case "question-card":
      content = (
        <QuestionCard
          request={{
            kind: "single",
            title: "Choose a deployment target",
            questions: [
              {
                id: "env",
                prompt: "Select the environment for this release. You can promote it later.",
                kind: "single",
                options: [
                  { id: "staging", label: "Staging" },
                  { id: "production", label: "Production" },
                ],
              },
            ],
          }}
          onSubmit={done}
        />
      );
      break;
    case "draft-review-card":
      content = (
        <DraftReviewCard
          title="Review patch"
          draft={
            isMini
              ? {
                  kind: "email",
                  subject: "Release update",
                  recipients: ["team@avrelkit.com"],
                  content: "Avrel v1 is ready for final review.",
                }
              : {
                  kind: "code_diff",
                  filename: "src/retry.ts",
                  content: SAMPLE_DIFF,
                }
          }
          onAccept={done}
          onReject={() => setNotice("Draft rejected.")}
        />
      );
      break;
    case "inline-form-card":
      content = (
        <InlineFormCard
          schema={{
            type: "object",
            title: "Incident details",
            properties: {
              service: { type: "string", title: "Service" },
              severity: { type: "string", title: "Severity", enum: ["sev1", "sev2", "sev3"] },
            },
            required: ["service", "severity"],
          }}
          placeholders={{ service: "e.g. payments-api" }}
          enumLabels={{
            severity: { sev1: "Critical", sev2: "High", sev3: "Moderate" },
          }}
          onSubmit={done}
        />
      );
      break;
    case "artifact-pane":
      content = isMini ? (
        <MiniArtifactPane
          resizable={false}
          artifacts={[
            {
              id: "code",
              kind: "code",
              language: "ts",
              title: "retry.ts",
              content:
                "export function nextRetryDelay(attempt: number) {\n  const cap = Math.min(30_000, 500 * 2 ** attempt);\n  return Math.round(Math.random() * cap);\n}",
              status: "complete",
            },
          ]}
        />
      ) : (
        <ArtifactPane
          resizable={false}
          artifacts={[
            {
              id: "diff",
              kind: "diff",
              title: "retry.ts",
              content: SAMPLE_DIFF,
              status: "complete",
            },
            {
              id: "md",
              kind: "markdown",
              title: "Summary",
              content: "## Release summary\n\nAll checks passed.",
              status: "complete",
            },
          ]}
        />
      );
      break;
    case "citation-drawer":
      content = (
        <div className="citation-preview-card">
          <div className="citation-preview-card__row">
            <button
              type="button"
              className="citation-preview-card__badge"
              onClick={() => setOpen(true)}
              aria-label="Open citation 1: html.spec.whatwg.org"
            >
              <Icon name="code" size={16} />
              html.spec.whatwg.org
            </button>
            <div>
              <strong>HTML Standard: Server-sent events</strong>
              <p>Resumable HTTP streaming with Last-Event-ID.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Icon name="books" size={16} />
            View {citations.length} sources
          </Button>
        </div>
      );
      break;
    case "connector-status-bar":
      content = (
        <ConnectorStatusBar
          transportStatus={previewState === "error" ? "offline" : "connected"}
          transportKind="sse"
          connectors={[
            { id: "github", name: "GitHub", status: "connected", latency_ms: 82 },
            { id: "ci", name: "CI", status: "degraded", message: "Queue delay" },
          ]}
        />
      );
      break;
    default: {
      const exhaustive: never = slug;
      return exhaustive;
    }
  }

  return (
    <div className={"component-preview " + (isMini ? "component-preview--mini" : "")}>
      {content}
      {slug === "citation-drawer" || (!isMini && slug === "streaming-message") ? (
        <CitationDrawer citations={citations} open={open} onOpenChange={setOpen} />
      ) : null}
      {notice && !isMini ? (
        <p className="component-preview__notice" role="status">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function ComposerPreview({ onNotice }: { onNotice: (notice: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="composer-preview">
      <Composer
        value={value}
        onChange={setValue}
        slashCommands={DEMO_COMMANDS}
        toolbarSlot={
          <Button
            size="sm"
            variant="ghost"
            aria-label="Show slash commands"
            onClick={() => setValue((current) => (current.startsWith("/") ? "" : "/"))}
          >
            <Icon name="slash" size={16} />
            <span>Commands</span>
          </Button>
        }
        onSend={(payload) => {
          onNotice("Sent: " + payload.content);
          setValue("");
        }}
        placeholder="Ask the agent anything… (type / for commands)"
      />
    </div>
  );
}

const MOBILE_QUERY = "(max-width: 767px)";
function subscribeMobile(callback: () => void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function MiniArtifactPane(props: ComponentProps<typeof ArtifactPane>) {
  const mobile = useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
  const [choice, setChoice] = useState<boolean | null>(null);
  return <ArtifactPane {...props} open={choice ?? !mobile} onOpenChange={setChoice} />;
}
