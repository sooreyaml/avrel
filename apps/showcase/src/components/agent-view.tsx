"use client";

import {
  useAvrelAgent,
  type AvrelRunStatus,
  type HitlRequestState,
  type TransportStatus,
} from "@avrel/adapters";
import { ConnectedApprovalCard } from "@avrel/ui/approval-card/connected";
import { ConnectedArtifactPane } from "@avrel/ui/artifact-pane/connected";
import { ConnectedCitationDrawer } from "@avrel/ui/citation-drawer/connected";
import { ConnectedComposer } from "@avrel/ui/composer/connected";
import { ConnectedConnectorStatusBar } from "@avrel/ui/connector-status-bar/connected";
import { ConnectedDraftReviewCard } from "@avrel/ui/draft-review-card/connected";
import { ConnectedInlineFormCard } from "@avrel/ui/inline-form-card/connected";
import { ConnectedMessageThread } from "@avrel/ui/message-thread/connected";
import { ConnectedPlanTracker } from "@avrel/ui/plan-tracker/connected";
import { ConnectedQuestionCard } from "@avrel/ui/question-card/connected";
import { ConnectedReasoningBlock } from "@avrel/ui/reasoning-block/connected";
import { ConnectedSubagentActivity } from "@avrel/ui/subagent-activity/connected";
import { ConnectedToolCallCard } from "@avrel/ui/tool-call-card/connected";
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@avrel/ui/primitives";
import { ErrorBanner, StatusBadge, type StatusTone } from "@avrel/ui/primitives";
import { useState } from "react";

const RUN_LABELS: Record<AvrelRunStatus | "idle", { label: string; tone: StatusTone }> = {
  idle: { label: "Idle", tone: "neutral" },
  pending: { label: "Pending", tone: "running" },
  running: { label: "Running", tone: "running" },
  awaiting_input: { label: "Awaiting input", tone: "warn" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  error: { label: "Error", tone: "error" },
};

const TRANSPORT_LABELS: Record<TransportStatus, string> = {
  idle: "Idle",
  connecting: "Connecting",
  open: "Connected",
  reconnecting: "Reconnecting",
  degraded: "Degraded",
  closed: "Stream closed",
  error: "Connection error",
};

function Hitl({ request }: { request: HitlRequestState }) {
  switch (request.kind) {
    case "approval":
      return request.draft ? (
        <ConnectedDraftReviewCard requestId={request.id} title={request.title ?? "Review draft"} />
      ) : (
        <ConnectedApprovalCard requestId={request.id} />
      );
    case "form":
      return <ConnectedInlineFormCard requestId={request.id} />;
    case "single":
    case "multi":
    case "stepped":
      return <ConnectedQuestionCard requestId={request.id} />;
  }
}

export function AgentView({
  mode,
  prompt,
  onReplayPrompt,
}: {
  mode: "replay" | "live";
  prompt?: string;
  onReplayPrompt?: () => void;
}) {
  const agent = useAvrelAgent();
  const { state, threadId } = agent;
  const [citationOpen, setCitationOpen] = useState(false);
  const [activeCitation, setActiveCitation] = useState<string | undefined>();
  const [tab, setTab] = useState("activity");

  const plans = Object.values(state.plans).filter((p) => p.threadId === threadId);
  const reasoning = Object.values(state.reasoningBlocks).filter((p) => p.threadId === threadId);
  const tools = Object.values(state.toolCalls).filter((p) => p.threadId === threadId);
  const hitl = Object.values(state.hitlRequests).filter((p) => p.threadId === threadId);
  const subagents = Object.values(state.subagents).filter((p) => p.threadId === threadId);
  const artifacts = Object.values(state.artifacts).filter((p) => p.threadId === threadId);
  const citations = Object.values(state.citations).filter((p) => p.threadId === threadId);
  const errors = Object.values(state.runs).filter((r) => r.threadId === threadId && r.error);
  const run = RUN_LABELS[agent.status];

  const openCitation = (id?: string) => {
    setActiveCitation(id);
    setCitationOpen(true);
  };

  return (
    <div className="agent-view" data-testid="agent-view">
      <div className="agent-view__status">
        <StatusBadge tone={run.tone} pulse={agent.status === "running"}>
          {run.label}
        </StatusBadge>
        <span className="muted">
          {mode === "replay" ? "Recorded trace" : "Live stream"} ·{" "}
          {TRANSPORT_LABELS[agent.transportStatus]}
        </span>
        {mode === "live" &&
        (agent.transportStatus === "error" ||
          agent.transportStatus === "degraded" ||
          agent.transportStatus === "reconnecting") ? (
          <Button size="sm" onClick={agent.reconnect}>
            Reconnect stream
          </Button>
        ) : null}
      </div>
      {mode === "live" && agent.transportStatus === "idle" ? null : <ConnectedConnectorStatusBar />}
      <div className="agent-view__columns">
        <section className="agent-conversation" aria-label="Conversation">
          {mode === "replay" && prompt ? (
            <div className="agent-conversation__prompt">
              <span className="eyebrow">You</span>
              <p>{prompt}</p>
            </div>
          ) : null}
          <ConnectedMessageThread
            className="agent-conversation__thread"
            connectionStatus={
              mode === "replay" && agent.transportStatus !== "reconnecting"
                ? "open"
                : agent.transportStatus
            }
            onCitationClick={(id) => openCitation(id)}
            emptyState={
              <p className="muted">
                {mode === "replay"
                  ? "Press Play or Step to start the recorded scenario."
                  : "Send a message to start a live agent run."}
              </p>
            }
          />
          {hitl.length > 0 ? (
            <div className="agent-conversation__gates" aria-label="Human input">
              {hitl.map((request) => (
                <div
                  key={request.id}
                  data-testid={"hitl-" + request.kind}
                  data-request-id={request.id}
                  data-resolved={request.status === "resolved" ? "true" : "false"}
                >
                  <Hitl request={request} />
                </div>
              ))}
            </div>
          ) : null}
          {errors.map((r) => (
            <ErrorBanner key={r.id}>{r.error?.message}</ErrorBanner>
          ))}
          {citations.length > 0 ? (
            <div className="actions">
              <Button onClick={() => openCitation()}>View {citations.length} sources</Button>
            </div>
          ) : null}
          {mode === "live" ? (
            <ConnectedComposer
              metadata={{ mock_delay_ms: 120 }}
              placeholder="Ask the live agent to investigate…"
            />
          ) : (
            <div className="actions">
              <Button
                onClick={onReplayPrompt}
                disabled={agent.status === "running" || agent.status === "awaiting_input"}
              >
                {agent.status === "idle" ? "Start scenario" : "Replay scenario"}
              </Button>
            </div>
          )}
        </section>
        <section className="agent-details" aria-label="Agent activity and artifacts">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="Workspace details">
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="artifacts">Artifacts ({artifacts.length})</TabsTrigger>
            </TabsList>
            <TabsContent value="activity" className="agent-details__content">
              {plans.length + reasoning.length + tools.length + subagents.length === 0 ? (
                <p className="empty-state">
                  Plans, reasoning, tool calls, and subagents will appear here as the agent works.
                </p>
              ) : null}
              {plans.map((p) => (
                <ConnectedPlanTracker key={p.id} planId={p.id} />
              ))}
              {reasoning.map((r) => (
                <ConnectedReasoningBlock key={r.id} blockId={r.id} defaultOpen />
              ))}
              {subagents.length > 0 ? (
                <ConnectedSubagentActivity defaultExpandedIds={subagents.map((s) => s.id)} />
              ) : null}
              {tools.map((t) => (
                <ConnectedToolCallCard key={t.id} callId={t.id} />
              ))}
            </TabsContent>
            <TabsContent value="artifacts" className="agent-details__content">
              {artifacts.length > 0 ? (
                <ConnectedArtifactPane resizable={false} />
              ) : (
                <p className="empty-state">
                  No artifacts yet. Generated documents and code will appear here.
                </p>
              )}
            </TabsContent>
          </Tabs>
        </section>
      </div>
      <ConnectedCitationDrawer
        open={citationOpen}
        onOpenChange={setCitationOpen}
        {...(activeCitation !== undefined ? { activeId: activeCitation } : {})}
      />
    </div>
  );
}
