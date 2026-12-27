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
import { Button } from "@avrel/ui/primitives";
import { StatusBadge } from "@avrel/ui/primitives";
import { QuestionCard } from "@avrel/ui/question-card";
import { ReasoningBlock } from "@avrel/ui/reasoning-block";
import { StreamingMessage } from "@avrel/ui/streaming-message";
import { SubagentActivity } from "@avrel/ui/subagent-activity";
import { ThemeProvider } from "@avrel/ui/theme-provider";
import { ThreadSidebar } from "@avrel/ui/thread-sidebar";
import { ToolCallCard } from "@avrel/ui/tool-call-card";
import { useState, useSyncExternalStore } from "react";
import type { ComponentSlug } from "../lib/catalog";

const citations = [
  {
    id: "preview-1",
    index: 1,
    title: "HTML Standard: Server-sent events",
    sourceUrl: "https://html.spec.whatwg.org/multipage/server-sent-events.html",
    snippet: "Server-sent events deliver a stream of updates over HTTP.",
  },
  {
    id: "preview-2",
    index: 2,
    title: "MDN: WebSockets API",
    sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API",
    snippet: "WebSockets provide bidirectional communication.",
  },
];

function ArtifactPreview() {
  const mobile = useSyncExternalStore(subscribeMobile, getMobile, () => false);
  const [open, setOpen] = useState(false);
  return (
    <>
      <ArtifactPane
        resizable={false}
        {...(mobile ? { open, onOpenChange: setOpen } : {})}
        artifacts={[
          {
            id: "md",
            kind: "markdown",
            title: "Summary",
            content: "## Release summary\n\nAll checks passed.",
            status: "complete",
          },
          {
            id: "code",
            kind: "code",
            title: "retry.ts",
            language: "typescript",
            content: "export const retryLimit = 3;",
            status: "complete",
          },
        ]}
      />
    </>
  );
}

const mobileQuery = "(max-width: 767px)";
function subscribeMobile(callback: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
function getMobile() {
  return window.matchMedia(mobileQuery).matches;
}

export function ComponentPreview({ slug }: { slug: ComponentSlug }) {
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("one");
  const done = () => setNotice("Response recorded.");

  let content;
  switch (slug) {
    case "theme-provider":
      content = (
        <div className="component-preview__themes">
          {(["minimal", "studio", "terminal"] as const).map((theme) => (
            <ThemeProvider key={theme} theme={theme} className="component-preview__theme">
              <strong>
                {theme === "minimal" ? "Minimal" : theme === "studio" ? "Studio" : "Terminal"}
              </strong>
              <p>Consistent components, distinct themes.</p>
              <Button
                variant="primary"
                onClick={() => setNotice("Selected " + theme + " preview.")}
              >
                Try {theme}
              </Button>
            </ThemeProvider>
          ))}
        </div>
      );
      break;
    case "streaming-message":
      content = (
        <StreamingMessage
          content={
            "The agent is **writing a response** with an inline citation [1].\n\n- Safe Markdown\n- Incremental updates"
          }
          citations={citations}
          onCitationClick={() => setOpen(true)}
        />
      );
      break;
    case "message-thread":
      content = (
        <MessageThread
          messages={[
            { id: "1", role: "user", content: "What changed in this release?" },
            {
              id: "2",
              role: "assistant",
              content: "This release adds **resumable streaming** and three new review components.",
            },
          ]}
        />
      );
      break;
    case "composer":
      content = (
        <Composer
          onSend={(payload) => setNotice("Sent: " + payload.content)}
          placeholder="Write a message…"
        />
      );
      break;
    case "thread-sidebar":
      content = (
        <ThreadSidebar
          threads={[
            { id: "one", title: "Review pull request", status: "awaiting_input" },
            { id: "two", title: "Research streaming protocols", status: "running" },
            { id: "three", title: "Incident triage", status: "idle" },
          ]}
          activeId={active}
          onSelect={setActive}
          onCreate={() => setNotice("New conversation requested.")}
        />
      );
      break;
    case "reasoning-block":
      content = (
        <ReasoningBlock
          content="I'll inspect the changed files, run the tests, and compare the results before proposing a fix."
          defaultOpen
          durationMs={1840}
        />
      );
      break;
    case "tool-call-card":
      content = (
        <ToolCallCard
          defaultExpanded
          call={{
            name: "github.get_diff",
            status: "done",
            args: { pull_number: 482 },
            output: { files_changed: 3, additions: 41, deletions: 7 },
            durationMs: 310,
          }}
        />
      );
      break;
    case "plan-tracker":
      content = (
        <PlanTracker
          steps={[
            { id: "1", title: "Fetch pull request diff", status: "done" },
            { id: "2", title: "Run test suite", status: "active" },
            { id: "3", title: "Draft review comment", status: "pending" },
          ]}
        />
      );
      break;
    case "subagent-activity":
      content = (
        <SubagentActivity
          defaultExpandedIds={["web", "reader"]}
          subagents={[
            {
              id: "web",
              name: "Web researcher",
              status: "running",
              children: [
                {
                  id: "reader",
                  name: "Source reader",
                  status: "running",
                  children: [
                    {
                      id: "extract",
                      name: "Snippet extractor",
                      status: "completed",
                      summary: "Extracted two relevant passages.",
                    },
                  ],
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
            description: "Applies the retry backoff patch to the pull request.",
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
            title: "Choose an environment",
            questions: [
              {
                id: "env",
                prompt: "Where should the agent deploy?",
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
          title="Review email"
          draft={{
            kind: "email",
            subject: "Release update",
            recipients: ["team@example.com"],
            content: "The release is ready for review.",
          }}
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
          onSubmit={done}
        />
      );
      break;
    case "artifact-pane":
      content = <ArtifactPreview />;
      break;
    case "citation-drawer":
      content = <Button onClick={() => setOpen(true)}>Open citations</Button>;
      break;
    case "connector-status-bar":
      content = (
        <ConnectorStatusBar
          transportStatus="connected"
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
    <div className="component-preview">
      {content}
      {slug === "citation-drawer" || slug === "streaming-message" ? (
        <CitationDrawer citations={citations} open={open} onOpenChange={setOpen} />
      ) : null}
      {notice ? (
        <div role="status">
          <StatusBadge tone="success">{notice}</StatusBadge>
        </div>
      ) : null}
    </div>
  );
}
