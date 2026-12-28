"use client";

import { ApprovalCard } from "@avrel/ui/approval-card";
import { ReasoningBlock } from "@avrel/ui/reasoning-block";
import { StreamingMessage } from "@avrel/ui/streaming-message";
import { ToolCallCard } from "@avrel/ui/tool-call-card";
import { useEffect, useState } from "react";

type DemoTab = "pr-review" | "deep-research" | "incident-triage";

interface DemoScenario {
  id: DemoTab;
  label: string;
  userPrompt: string;
  toolCount: number;
  durationMs: number;
  reasoning: string;
  toolName: string;
  toolDurationMs: number;
  toolArgs: Record<string, unknown>;
  toolOutput: Record<string, unknown>;
  answer: string;
  citations: { id: string; index: number; title: string; sourceUrl: string; snippet: string }[];
  approval: {
    tool_name: string;
    title: string;
    description: string;
    args: Record<string, unknown>;
    editable_fields: string[];
  };
}

const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "pr-review",
    label: "PR Code Review",
    userPrompt: "Review PR #482 for retry backoff safety and propose a patch if needed.",
    toolCount: 4,
    durationMs: 2400,
    reasoning:
      "Checked github.get_diff on PR #482, inspected exponential backoff bounds in packages/adapters/src/sse.ts, and verified jitter prevents thundering-herd reconnects.",
    toolName: "github.get_diff",
    toolDurationMs: 280,
    toolArgs: {
      repo: "sooreyaml/avrel",
      pull_number: 482,
      paths: ["packages/adapters/src/sse.ts"],
    },
    toolOutput: { files_changed: 2, additions: 34, deletions: 9, unbounded_retry: true },
    answer:
      "Found an unbounded retry loop in `sse.ts` [1]. Cap the delay at `30_000ms` with full jitter [2]:\n\n```ts\nexport function nextRetryDelay(attempt: number): number {\n  const cap = Math.min(30_000, 500 * 2 ** attempt);\n  return Math.round(Math.random() * cap);\n}\n```",
    citations: [
      {
        id: "c1",
        index: 1,
        title: "packages/adapters/src/sse.ts · L84–L98",
        sourceUrl: "https://github.com/sooreyaml/avrel",
        snippet: "Retry delay currently multiplies 500 * 2 ** attempt without an upper bound.",
      },
      {
        id: "c2",
        index: 2,
        title: "AWS Architecture Blog: Exponential Backoff & Jitter",
        sourceUrl: "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/",
        snippet: "Full jitter spreads reconnect bursts evenly across the retry window.",
      },
    ],
    approval: {
      tool_name: "github.push_commit",
      title: "Push bounded backoff fix to PR #482?",
      description: "Commits the capped jitter helper to branch fix/retry-backoff and re-runs CI.",
      args: {
        branch: "fix/retry-backoff",
        message: "fix(adapters): cap SSE retry backoff with full jitter",
      },
      editable_fields: ["message"],
    },
  },
  {
    id: "deep-research",
    label: "Deep Research",
    userPrompt: "Compare SSE + POST vs WebSockets for resumable agent token streaming.",
    toolCount: 5,
    durationMs: 3100,
    reasoning:
      "Retrieved WHATWG Server-Sent Events spec, RFC 6455 WebSocket framing details, and proxy buffering notes for Traefik/Cloudflare.",
    toolName: "web.search_sources",
    toolDurationMs: 420,
    toolArgs: { query: "SSE Last-Event-ID vs WebSocket resumable streaming", limit: 5 },
    toolOutput: { results: 5, top_sources: ["html.spec.whatwg.org", "developer.mozilla.org"] },
    answer:
      "**SSE + POST** gives automatic `Last-Event-ID` resume over standard HTTP/2 [1], while **WebSockets** cut round-trip overhead for bidirectional HITL replies [2]. Avrel supports both with one canonical event envelope.",
    citations: [
      {
        id: "r1",
        index: 1,
        title: "HTML Standard: Server-Sent Events",
        sourceUrl: "https://html.spec.whatwg.org/multipage/server-sent-events.html",
        snippet: "EventSource automatically reconnects and forwards Last-Event-ID.",
      },
      {
        id: "r2",
        index: 2,
        title: "MDN: The WebSocket API",
        sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API",
        snippet: "Full-duplex messaging over a single persistent TCP connection.",
      },
    ],
    approval: {
      tool_name: "docs.publish_adr",
      title: "Save transport comparison ADR?",
      description: "Writes ADR-014 to docs/architecture/transport-selection.md.",
      args: { path: "docs/architecture/transport-selection.md", format: "markdown" },
      editable_fields: ["path"],
    },
  },
  {
    id: "incident-triage",
    label: "Incident Triage",
    userPrompt:
      "Checkout p99 latency spiked to 4.2s in eu-west-2. Diagnose and propose mitigation.",
    toolCount: 3,
    durationMs: 1900,
    reasoning:
      "Correlated Grafana p99 spike with deploy #914, queried Postgres pg_stat_activity, and identified connection pool saturation on checkout-worker.",
    toolName: "metrics.query_latency",
    toolDurationMs: 195,
    toolArgs: { service: "checkout-api", region: "eu-west-2", window: "15m" },
    toolOutput: { p99_ms: 4210, db_pool_wait_ms: 3680, active_conns: 100, max_conns: 100 },
    answer:
      "Deploy `#914` raised worker concurrency from `16` to `64`, exhausting the `100`-connection Postgres pool (`3.68s` pool wait) [1]. Rolling back concurrency restores p99 under `220ms` [2].",
    citations: [
      {
        id: "i1",
        index: 1,
        title: "pg_stat_activity · checkout-primary",
        sourceUrl: "https://avrelkit.com/protocol",
        snippet: "100/100 connections active; 42 queries waiting on pool checkout.",
      },
      {
        id: "i2",
        index: 2,
        title: "Runbook: Checkout Pool Saturation",
        sourceUrl: "https://avrelkit.com/docs",
        snippet:
          "Keep worker concurrency <= 20 per replica unless PgBouncer transaction pooling is enabled.",
      },
    ],
    approval: {
      tool_name: "k8s.scale_config",
      title: "Revert checkout-worker concurrency to 16?",
      description: "Updates WORKER_CONCURRENCY=16 on deployment/checkout-worker in eu-west-2.",
      args: { deployment: "checkout-worker", env: "WORKER_CONCURRENCY=16", region: "eu-west-2" },
      editable_fields: ["env"],
    },
  },
];

export function HeroAgentStage() {
  const [activeTab, setActiveTab] = useState<DemoTab>("pr-review");
  const [replaySeed, setReplaySeed] = useState(0);
  const [visibleChars, setVisibleChars] = useState<number>(9999);
  const [decision, setDecision] = useState<Record<string, "approved" | "denied">>({});
  const [activeCitation, setActiveCitation] = useState<string | null>(null);

  const scenario = DEMO_SCENARIOS.find((s) => s.id === activeTab) ?? DEMO_SCENARIOS[0]!;
  const isStreaming = visibleChars < scenario.answer.length;

  const replayHero = () => {
    setReplaySeed((n) => n + 1);
    setVisibleChars(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 9999 : 0);
  };

  useEffect(() => {
    if (replaySeed === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setVisibleChars((prev) => {
        const next = prev + 8;
        if (next >= scenario.answer.length) {
          window.clearInterval(timer);
          return scenario.answer.length;
        }
        return next;
      });
    }, 24);
    return () => window.clearInterval(timer);
  }, [activeTab, replaySeed, scenario.answer.length]);

  const displayedAnswer = scenario.answer.slice(0, visibleChars);
  const currentDecision = decision[scenario.id];
  const selectedCite = scenario.citations.find((c) => c.id === activeCitation);

  return (
    <div className="agent-window" aria-label="Interactive Avrel agent demo">
      <div className="agent-window__chrome">
        <div className="agent-window__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="agent-window__tabs" role="tablist" aria-label="Live replay scenarios">
          {DEMO_SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={activeTab === s.id}
              data-active={activeTab === s.id ? "true" : undefined}
              className="agent-window__tab"
              onClick={() => {
                setActiveTab(s.id);
                setActiveCitation(null);
                replayHero();
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="agent-window__replay"
          onClick={() => {
            setDecision((prev) => {
              const next = { ...prev };
              delete next[scenario.id];
              return next;
            });
            setActiveCitation(null);
            replayHero();
          }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3.2 6.5A5.25 5.25 0 0113 5.5M12.8 9.5A5.25 5.25 0 013 10.5M13 2.75V5.5H10.25M3 13.25V10.5H5.75"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Replay
        </button>
      </div>

      <div className="agent-window__body">
        <div className="agent-window__user">
          <span className="agent-window__role">You</span>
          <div className="agent-window__bubble">{scenario.userPrompt}</div>
        </div>

        <div className="agent-window__assistant">
          <div className="agent-window__assistant-head">
            <span className="agent-window__role">Avrel Agent</span>
            <span className="agent-window__status">
              <span
                className={"status-dot " + (isStreaming ? "status-dot--live" : "status-dot--ok")}
                aria-hidden="true"
              />
              {isStreaming ? "Streaming tokens…" : "Awaiting approval"}
            </span>
          </div>

          <div className="agent-window__stack">
            <ReasoningBlock
              title="Agent trace"
              content={scenario.reasoning}
              toolCount={scenario.toolCount}
              durationMs={scenario.durationMs}
              isThinking={isStreaming && visibleChars < 30}
              defaultOpen={false}
            />

            <ToolCallCard
              key={scenario.id + "-tool"}
              defaultExpanded
              defaultView="request"
              call={{
                name: scenario.toolName,
                status: "done",
                args: scenario.toolArgs,
                output: scenario.toolOutput,
                durationMs: scenario.toolDurationMs,
              }}
            />

            <div className="agent-window__message">
              <StreamingMessage
                content={displayedAnswer}
                isStreaming={isStreaming}
                citations={scenario.citations}
                onCitationClick={(id) => setActiveCitation((cur) => (cur === id ? null : id))}
              />
              {selectedCite ? (
                <div className="agent-window__cite-note" role="note">
                  <div>
                    <strong>
                      [{selectedCite.index}] {selectedCite.title}
                    </strong>
                    <p>{selectedCite.snippet}</p>
                  </div>
                  <button
                    type="button"
                    className="agent-window__cite-close"
                    onClick={() => setActiveCitation(null)}
                    aria-label="Close source preview"
                  >
                    ×
                  </button>
                </div>
              ) : null}
            </div>

            {currentDecision ? (
              <div className="agent-window__resolved" role="status">
                <span>
                  {currentDecision === "approved"
                    ? "✓ Action approved — agent resuming execution."
                    : "✕ Action denied — agent halted before mutating state."}
                </span>
                <button
                  type="button"
                  className="agent-window__reset-gate"
                  onClick={() =>
                    setDecision((prev) => {
                      const next = { ...prev };
                      delete next[scenario.id];
                      return next;
                    })
                  }
                >
                  Reset gate
                </button>
              </div>
            ) : (
              <ApprovalCard
                key={scenario.id + "-approval"}
                request={scenario.approval}
                onApprove={() => setDecision((prev) => ({ ...prev, [scenario.id]: "approved" }))}
                onDeny={() => setDecision((prev) => ({ ...prev, [scenario.id]: "denied" }))}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
