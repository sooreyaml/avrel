"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/ArrowClockwise";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ArrowCounterClockwise";
import { CheckIcon } from "@phosphor-icons/react/Check";
import { CodeIcon } from "@phosphor-icons/react/Code";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/EnvelopeSimple";
import { GitPullRequestIcon } from "@phosphor-icons/react/GitPullRequest";
import { HandPalmIcon } from "@phosphor-icons/react/HandPalm";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import { PauseIcon } from "@phosphor-icons/react/Pause";
import { PlayIcon } from "@phosphor-icons/react/Play";
import { SparkleIcon } from "@phosphor-icons/react/Sparkle";
import { ApprovalCard } from "@avrel/ui/approval-card";
import { ArtifactPane } from "@avrel/ui/artifact-pane";
import { Composer } from "@avrel/ui/composer";
import { ConnectorStatusBar } from "@avrel/ui/connector-status-bar";
import { PlanTracker } from "@avrel/ui/plan-tracker";
import { ReasoningBlock } from "@avrel/ui/reasoning-block";
import { StreamingMessage } from "@avrel/ui/streaming-message";
import { ToolCallCard } from "@avrel/ui/tool-call-card";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_DEMO_GUIDE_STATE,
  readDemoGuideState,
  shouldShowDemoGuide,
  writeDemoGuideState,
  type DemoGuideState,
} from "../lib/demo-guide";

export type DemoScenarioId = "code-review" | "research" | "email-triage";
type Decision = "approved" | "edited" | "denied";
type Speed = 0.5 | 1 | 2;

interface DemoTool {
  name: string;
  target: string;
  args: Record<string, unknown>;
  output: Record<string, unknown>;
  ms: number;
}

interface DemoScenario {
  id: DemoScenarioId;
  title: string;
  tagline: string;
  prompt: string;
  Icon: typeof GitPullRequestIcon;
  steps: string[];
  reasoning: string;
  tools: DemoTool[];
  answer: string;
  gate: {
    tool: string;
    title: string;
    description: string;
    args: Record<string, string>;
    editable: string[];
  };
  pushTool: DemoTool;
  artifact: { title: string; filename: string; kind: "diff" | "markdown"; content: string };
  done: Record<Decision, string>;
  connectors: { id: string; name: string; status: "connected" }[];
}

const DIFF = [
  "diff --git a/packages/adapters/src/sse.ts b/packages/adapters/src/sse.ts",
  "--- a/packages/adapters/src/sse.ts",
  "+++ b/packages/adapters/src/sse.ts",
  "@@ -84,6 +84,8 @@ export function nextRetryDelay(attempt: number): number {",
  "-  return 500 * 2 ** attempt;",
  "+  const cap = Math.min(30_000, 500 * 2 ** attempt);",
  "+  return Math.round(Math.random() * cap);",
  " }",
].join("\n");

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "code-review",
    title: "Code review agent",
    tagline: "Reviews PR #482, finds a retry bug, and asks before pushing a fix.",
    prompt: "Review PR #482 for retry backoff safety and propose a patch if needed.",
    Icon: GitPullRequestIcon,
    steps: ["Read the PR diff", "Run the test suite", "Push the suggested fix"],
    reasoning:
      "The diff adds exponential backoff but never caps the delay, so attempt 12 waits over half an hour. I'll cap at 30s and add full jitter, then check the tests before asking to push.",
    tools: [
      {
        name: "github.get_diff",
        target: "sooreyaml/avrel#482",
        args: { pr: 482 },
        output: { files: 3, additions: 41, deletions: 12 },
        ms: 310,
      },
      {
        name: "ci.run_tests",
        target: "fix/retry-backoff",
        args: { suite: "adapters" },
        output: { passed: 58, failed: 1, failing: "sse retry caps delay" },
        ms: 4200,
      },
    ],
    answer:
      "Found an unbounded retry loop in `sse.ts`. The delay doubles forever, so a long outage stalls reconnects. I capped it at `30_000ms` with full jitter and the suite passes. Want me to push the fix?",
    gate: {
      tool: "github.push_commit",
      title: "Push bounded backoff fix to PR #482?",
      description: "Commits the capped jitter helper to branch fix/retry-backoff and re-runs CI.",
      args: {
        branch: "fix/retry-backoff",
        message: "fix(adapters): cap SSE retry backoff with full jitter",
      },
      editable: ["message"],
    },
    pushTool: {
      name: "github.push_commit",
      target: "fix/retry-backoff",
      args: { branch: "fix/retry-backoff" },
      output: { commit: "a3f91c2", ci: "passing" },
      ms: 1840,
    },
    artifact: {
      title: "retry-backoff.patch",
      filename: "retry-backoff.patch",
      kind: "diff",
      content: DIFF,
    },
    done: {
      approved: "Pushed **a3f91c2** to `fix/retry-backoff`. CI is green.",
      edited: "Pushed **a3f91c2** with your edited commit message. CI is green.",
      denied:
        "Okay, I didn't push anything. The patch is saved as an artifact if you want it later.",
    },
    connectors: [
      { id: "github", name: "GitHub", status: "connected" },
      { id: "ci", name: "CI Runner", status: "connected" },
    ],
  },
  {
    id: "research",
    title: "Research agent",
    tagline: "Searches sources, cites them, and asks before publishing a brief.",
    prompt: "Compare SSE and WebSockets for resumable agent streams and write a short brief.",
    Icon: MagnifyingGlassIcon,
    steps: ["Search primary sources", "Cross-check claims", "Publish the brief"],
    reasoning:
      "SSE resumes automatically with Last-Event-ID, while WebSockets need an application-level cursor. I'll gather the specs and two field reports before drafting.",
    tools: [
      {
        name: "web.search",
        target: "resumable streams",
        args: { q: "SSE Last-Event-ID resume" },
        output: { results: 8 },
        ms: 640,
      },
      {
        name: "docs.read",
        target: "html.spec.whatwg.org",
        args: { url: "https://html.spec.whatwg.org" },
        output: { sections: 3 },
        ms: 910,
      },
    ],
    answer:
      "SSE is the simpler default for one-way resumable streams: the browser reconnects and replays from `Last-Event-ID`. WebSockets fit when the client must also send mid-stream. The draft brief is ready to publish.",
    gate: {
      tool: "docs.publish",
      title: "Publish the streaming brief?",
      description: "Publishes the brief to the team workspace.",
      args: { title: "SSE vs WebSockets for agent streams", visibility: "team" },
      editable: ["title"],
    },
    pushTool: {
      name: "docs.publish",
      target: "team workspace",
      args: { visibility: "team" },
      output: { url: "/briefs/streaming" },
      ms: 720,
    },
    artifact: {
      title: "streaming-brief.md",
      filename: "streaming-brief.md",
      kind: "markdown",
      content:
        "## SSE vs WebSockets\n\n- **SSE**: resumable by default via Last-Event-ID.\n- **WebSockets**: bidirectional, needs an app-level cursor.\n\nRecommendation: start with SSE.",
    },
    done: {
      approved: "Published the brief to the team workspace.",
      edited: "Published the brief with your edited title.",
      denied: "Not published. The brief stays here as a draft artifact.",
    },
    connectors: [
      { id: "web", name: "Web Search", status: "connected" },
      { id: "docs", name: "Docs", status: "connected" },
    ],
  },
  {
    id: "email-triage",
    title: "Email triage",
    tagline: "Sorts the inbox, drafts replies, and asks before sending.",
    prompt: "Triage my inbox and draft replies for anything urgent.",
    Icon: EnvelopeSimpleIcon,
    steps: ["Sort unread mail", "Draft urgent replies", "Send approved replies"],
    reasoning:
      "Three threads are urgent: a customer outage, a contract question, and a renewal. I'll draft replies for those and leave newsletters alone.",
    tools: [
      {
        name: "gmail.list",
        target: "inbox",
        args: { unread: true },
        output: { threads: 23, urgent: 3 },
        ms: 480,
      },
      {
        name: "gmail.draft",
        target: "3 replies",
        args: { tone: "concise" },
        output: { drafts: 3 },
        ms: 1300,
      },
    ],
    answer:
      "I found **3 urgent threads** out of 23 unread and drafted replies for each. Nothing has been sent yet.",
    gate: {
      tool: "gmail.send",
      title: "Send 3 drafted replies?",
      description: "Sends the drafted replies to the urgent threads.",
      args: { drafts: "3", from: "support@avrelkit.com" },
      editable: ["from"],
    },
    pushTool: {
      name: "gmail.send",
      target: "3 replies",
      args: { drafts: 3 },
      output: { sent: 3 },
      ms: 950,
    },
    artifact: {
      title: "reply-draft.md",
      filename: "reply-draft.md",
      kind: "markdown",
      content:
        "Hi Dana,\n\nThanks for flagging this. We've identified the cause and a fix is rolling out now.\n\nBest,\nSupport",
    },
    done: {
      approved: "Sent all 3 replies.",
      edited: "Sent all 3 replies from your edited sender address.",
      denied: "Nothing was sent. The drafts are saved in your Drafts folder.",
    },
    connectors: [
      { id: "gmail", name: "Gmail", status: "connected" },
      { id: "calendar", name: "Calendar", status: "connected" },
    ],
  },
];

type GuideKey = "reasoning" | "plan" | "tools" | "streaming" | "approval" | "artifact";

const GUIDE: { key: GuideKey; label: string; component: string; slug: string; text: string }[] = [
  {
    key: "reasoning",
    label: "Reasoning",
    component: "ReasoningBlock",
    slug: "reasoning-block",
    text: "The agent's thinking is visible and collapsible, with an elapsed timer.",
  },
  {
    key: "plan",
    label: "Plan",
    component: "PlanTracker",
    slug: "plan-tracker",
    text: "A multi-step plan updates as each step finishes.",
  },
  {
    key: "tools",
    label: "Tool calls",
    component: "ToolCallCard",
    slug: "tool-call-card",
    text: "Every tool call shows its request, response, and timing.",
  },
  {
    key: "streaming",
    label: "Streaming",
    component: "StreamingMessage",
    slug: "streaming-message",
    text: "Replies stream in token by token as Markdown, with code and citations.",
  },
  {
    key: "approval",
    label: "Approval",
    component: "ApprovalCard",
    slug: "approval-card",
    text: "Sensitive actions pause for you. Approve, edit, or deny, and the run reacts.",
  },
  {
    key: "artifact",
    label: "Artifact",
    component: "ArtifactPane",
    slug: "artifact-pane",
    text: "Finished work opens as an artifact you can inspect, copy, or download.",
  },
];

// Timeline in ms at 1x. The run pauses at GATE until the visitor decides.
const T = {
  reasoning: 300,
  plan: 1500,
  tool1: 2400,
  tool1done: 3400,
  tool2: 4000,
  tool2done: 5200,
  answer: 5800,
  gate: 8200,
};
const GATE = T.gate;
const POST = { act: 400, artifact: 1800, done: 3000, end: 3800 };

function resolveDemoScenario(raw: string | null): DemoScenarioId {
  if (raw === "research" || raw === "email-triage" || raw === "code-review") return raw;
  return "code-review";
}

function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobile(mq.matches);
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return mobile;
}

function Highlight({
  active,
  guide,
  step,
  total,
  onSkip,
  children,
}: {
  active: boolean;
  guide: (typeof GUIDE)[number];
  step: number;
  total: number;
  onSkip: () => void;
  children: ReactNode;
}) {
  return (
    <div className={"demo-hl" + (active ? " demo-hl--active" : "")} data-guide={guide.key}>
      {children}
      {active ? (
        <aside className="demo-callout" role="note" aria-label={guide.component + " highlight"}>
          <div className="demo-callout__top">
            <span className="demo-callout__step">
              {step} / {total} · {guide.label}
            </span>
            <SparkleIcon size={14} aria-hidden="true" />
          </div>
          <p className="demo-callout__title">{guide.component}</p>
          <p className="demo-callout__text">{guide.text}</p>
          <div className="demo-callout__actions">
            <Link href={"/components/" + guide.slug} className="demo-callout__link">
              <CodeIcon size={14} aria-hidden="true" />
              See the code
            </Link>
            <button type="button" className="demo-callout__skip" onClick={onSkip}>
              Hide tips
            </button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}

interface FollowUp {
  id: string;
  prompt: string;
  reply: string;
}

export function DemoExperience() {
  const searchParams = useSearchParams();
  const initialScenario = resolveDemoScenario(searchParams.get("scenario"));

  const [scenarioId, setScenarioId] = useState<DemoScenarioId>(initialScenario);
  const [phase, setPhase] = useState<"pick" | "run">("pick");
  const [clock, setClock] = useState(0);
  const [postClock, setPostClock] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [editedArgs, setEditedArgs] = useState<Record<string, unknown> | null>(null);
  const [guideState, setGuideState] = useState<DemoGuideState>(DEFAULT_DEMO_GUIDE_STATE);
  const [guideOn, setGuideOn] = useState(true);
  const [artifactOpen, setArtifactOpen] = useState(true);
  const [runId, setRunId] = useState(0);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const threadRef = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();

  // Hydrate first-visit guide preference from localStorage (SSR / private-mode safe).
  useEffect(() => {
    const stored = readDemoGuideState();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGuideState(stored);
    setGuideOn(shouldShowDemoGuide(stored));
  }, []);

  // Sync scenario query param if navigated from command search while on picker.
  useEffect(() => {
    const q = searchParams.get("scenario");
    if (q) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setScenarioId(resolveDemoScenario(q));
    }
  }, [searchParams]);

  const scenario = DEMO_SCENARIOS.find((s) => s.id === scenarioId) ?? DEMO_SCENARIOS[0]!;
  const atGate = phase === "run" && clock >= GATE && decision === null;
  const finished = decision !== null && postClock >= POST.end;

  function toggleGuide(next?: boolean) {
    setGuideOn((prev) => {
      const target = typeof next === "boolean" ? next : !prev;
      const updated: DemoGuideState = {
        visited: true,
        preference: target ? "on" : "off",
      };
      setGuideState(updated);
      writeDemoGuideState(updated);
      return target;
    });
  }

  function start(id: DemoScenarioId = scenarioId) {
    // Mark the visitor as having started a run so their second visit starts with tips off
    // unless they explicitly toggled Guide on/off. Keep the current first-visit run guided!
    if (!guideState.visited) {
      const updated: DemoGuideState = {
        visited: true,
        preference: guideState.preference,
      };
      setGuideState(updated);
      writeDemoGuideState(updated);
    }
    setScenarioId(id);
    setPhase("run");
    setClock(0);
    setPostClock(0);
    setDecision(null);
    setEditedArgs(null);
    setArtifactOpen(!mobile);
    setFollowUps([]);
    setPlaying(true);
    setRunId((n) => n + 1);
  }

  function decide(d: Decision, args?: Record<string, unknown>) {
    setDecision(d);
    if (args) setEditedArgs(args);
    setPostClock(0);
    setArtifactOpen(!mobile);
    setPlaying(true);
  }

  useEffect(() => {
    if (phase !== "run" || !playing || atGate || finished) return;
    const stepMs = 60;
    const id = window.setInterval(() => {
      if (decision === null) {
        setClock((c) => Math.min(GATE, c + stepMs * speed));
      } else {
        setPostClock((c) => Math.min(POST.end, c + stepMs * speed));
      }
    }, stepMs);
    return () => window.clearInterval(id);
  }, [phase, playing, speed, atGate, finished, decision]);

  const guideKey: GuideKey | null = useMemo(() => {
    if (!guideOn || phase !== "run") return null;
    if (decision !== null && postClock >= POST.artifact) return "artifact";
    if (clock >= GATE) return "approval";
    if (clock >= T.answer) return "streaming";
    if (clock >= T.tool1) return "tools";
    if (clock >= T.plan) return "plan";
    if (clock >= T.reasoning) return "reasoning";
    return null;
  }, [guideOn, phase, clock, postClock, decision]);

  const reached = useMemo(() => {
    const s = new Set<GuideKey>();
    if (clock >= T.reasoning) s.add("reasoning");
    if (clock >= T.plan) s.add("plan");
    if (clock >= T.tool1) s.add("tools");
    if (clock >= T.answer) s.add("streaming");
    if (clock >= GATE) s.add("approval");
    if (decision !== null && postClock >= POST.artifact) s.add("artifact");
    return s;
  }, [clock, postClock, decision]);

  // Keep the highlighted callout or finished banner in view.
  useEffect(() => {
    const el = threadRef.current;
    if (!el || phase !== "run") return;
    const settle = window.setTimeout(() => {
      if (!finished) return;
      if (mobile) {
        const fin = el.querySelector<HTMLElement>(".demo-finished");
        if (!fin) return;
        const delta = fin.getBoundingClientRect().bottom - (window.innerHeight - 16);
        if (delta > 0) window.scrollBy({ top: delta, behavior: "auto" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    }, 350);
    const id = window.setTimeout(() => {
      if (finished) {
        if (mobile) {
          const fin = el.querySelector<HTMLElement>(".demo-finished");
          if (!fin) return;
          const delta = fin.getBoundingClientRect().bottom - (window.innerHeight - 16);
          if (delta > 0) window.scrollBy({ top: delta, behavior: "auto" });
        } else {
          el.scrollTop = el.scrollHeight;
        }
        return;
      }
      const active = el.querySelector<HTMLElement>(".demo-hl--active");
      if (!active) return;
      const target = active.querySelector<HTMLElement>(".demo-callout") ?? active;
      if (mobile) {
        const rect = target.getBoundingClientRect();
        const delta = rect.bottom - (window.innerHeight - 16);
        if (delta > 0) window.scrollBy({ top: delta, behavior: "auto" });
        else if (rect.top < 150) window.scrollBy({ top: rect.top - 150, behavior: "auto" });
        return;
      }
      const top =
        target.getBoundingClientRect().bottom -
        el.getBoundingClientRect().top +
        el.scrollTop -
        el.clientHeight +
        16;
      el.scrollTop = Math.max(0, top);
    }, 80);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(settle);
    };
  }, [guideKey, finished, phase, mobile, runId]);

  if (phase === "pick") {
    return (
      <div className="demo-page demo-page--pick">
        <div className="demo-hero">
          <p className="eyebrow">Demo</p>
          <h1>
            Pick an agent. <span className="hero__title-dim">Press Run. Step in when it asks.</span>
          </h1>
          <p className="demo-hero__sub">
            Watch a real Avrel run unfold: reasoning, a plan, tool calls, and streaming. When the
            agent needs a decision, you approve, edit, or deny.
          </p>

          <div className="demo-scenarios" role="radiogroup" aria-label="Choose a demo scenario">
            {DEMO_SCENARIOS.map((s) => {
              const selected = s.id === scenarioId;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="demo-scenario"
                  data-selected={selected ? "true" : undefined}
                  onClick={() => setScenarioId(s.id)}
                >
                  <span className="demo-scenario__icon" aria-hidden="true">
                    <s.Icon size={20} weight="regular" />
                  </span>
                  <span className="demo-scenario__title">{s.title}</span>
                  <span className="demo-scenario__tag">{s.tagline}</span>
                  {selected ? (
                    <span className="demo-scenario__check" aria-hidden="true">
                      <CheckIcon size={12} weight="bold" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="demo-hero__run">
            <button
              type="button"
              className="btn-chassis btn-chassis--primary btn-chassis--lg demo-run-btn"
              onClick={() => start()}
            >
              <PlayIcon size={16} weight="fill" aria-hidden="true" />
              Run {scenario.title.toLowerCase()}
            </button>
            <p className="demo-hero__hint">
              <HandPalmIcon size={14} aria-hidden="true" />
              {guideOn
                ? "Guided tour on the first run · about 12 seconds"
                : "Guided tour is off · turn Guide on anytime during the run"}
            </p>
          </div>

          <ol className="demo-hero__steps" aria-label="Components shown in this run">
            {GUIDE.map((g, i) => (
              <li key={g.key}>
                <span>{i + 1}</span>
                {g.label}
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const planSteps = scenario.steps.map((title, i) => {
    let status: "pending" | "active" | "done" = "pending";
    if (i === 0) status = clock >= T.tool1done ? "done" : clock >= T.tool1 ? "active" : "pending";
    if (i === 1) status = clock >= T.tool2done ? "done" : clock >= T.tool2 ? "active" : "pending";
    if (i === 2) {
      if (decision === "denied") status = "pending";
      else if (decision !== null && postClock >= POST.done) status = "done";
      else if (decision !== null) status = "active";
      else if (clock >= GATE) status = "active";
    }
    return { id: String(i), title, status };
  });

  const answerPct = Math.min(1, Math.max(0, (clock - T.answer) / (GATE - T.answer - 400)));
  const answerLen = Math.max(12, Math.floor(scenario.answer.length * answerPct));
  const answerStreaming = clock >= T.answer && answerPct < 1;

  const statusLabel = atGate
    ? "Waiting for you"
    : finished
      ? decision === "denied"
        ? "Completed · nothing sent"
        : "Completed · Ready"
      : !playing
        ? "Paused"
        : "Running";

  const guideProps = (key: GuideKey) => {
    const g = GUIDE.find((x) => x.key === key)!;
    return {
      active: guideKey === key,
      guide: g,
      step: GUIDE.findIndex((x) => x.key === key) + 1,
      total: GUIDE.length,
      onSkip: () => toggleGuide(false),
    };
  };

  return (
    <div className="demo-page demo-page--run">
      <div className="demo-run-head">
        <div className="demo-run-head__scenarios" role="radiogroup" aria-label="Scenario">
          {DEMO_SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === scenarioId}
              className="demo-run-chip"
              data-selected={s.id === scenarioId ? "true" : undefined}
              onClick={() => start(s.id)}
            >
              <s.Icon size={15} aria-hidden="true" />
              {s.title}
            </button>
          ))}
        </div>
        <div className="demo-controls" role="toolbar" aria-label="Playback controls">
          <button
            type="button"
            className="demo-ctrl"
            onClick={() => start()}
            aria-label="Replay run"
          >
            <ArrowCounterClockwiseIcon size={16} aria-hidden="true" />
            <span>Replay</span>
          </button>
          <button
            type="button"
            className="demo-ctrl"
            onClick={() => setPlaying((p) => !p)}
            aria-pressed={!playing}
            aria-label={playing ? "Pause" : "Play"}
            disabled={atGate || finished}
          >
            {playing && !atGate && !finished ? (
              <PauseIcon size={16} aria-hidden="true" />
            ) : (
              <PlayIcon size={16} aria-hidden="true" />
            )}
          </button>
          <div className="segmented demo-speed" role="radiogroup" aria-label="Playback speed">
            {([0.5, 1, 2] as Speed[]).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={speed === s}
                className="segmented__btn"
                data-active={speed === s ? "true" : undefined}
                onClick={() => setSpeed(s)}
              >
                {s}×
              </button>
            ))}
          </div>
          <button
            type="button"
            className="demo-ctrl"
            aria-pressed={guideOn}
            data-active={guideOn ? "true" : undefined}
            onClick={() => toggleGuide()}
          >
            <SparkleIcon size={16} aria-hidden="true" />
            <span>Guide</span>
          </button>
        </div>
      </div>

      <div className="demo-run-layout">
        <div className="agent-window demo-stage">
          <div className="agent-window__chrome demo-stage__chrome">
            <div className="demo-stage__title">
              <scenario.Icon size={16} aria-hidden="true" />
              <span>{scenario.title}</span>
            </div>
            <span
              className="demo-stage__status"
              data-state={atGate ? "waiting" : finished ? "done" : "running"}
            >
              <span className="demo-stage__dot" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          <div className="demo-stage__connectors">
            <ConnectorStatusBar
              transportStatus={finished ? "idle" : "connected"}
              transportKind="sse"
              connectors={scenario.connectors}
              latencyMs={42}
            />
          </div>
          <div className="demo-thread" ref={threadRef}>
            <div className="agent-window__user demo-user">
              <span className="agent-window__role">You</span>
              <div className="agent-window__bubble">{scenario.prompt}</div>
            </div>

            <div className="demo-assistant">
              <div className="agent-window__assistant-head">
                <span className="agent-window__role">Avrel Agent</span>
              </div>

              {clock >= T.reasoning ? (
                <Highlight {...guideProps("reasoning")}>
                  <ReasoningBlock
                    content={scenario.reasoning}
                    isThinking={clock < T.plan}
                    durationMs={clock < T.plan ? null : 2400}
                    defaultOpen={clock < T.plan}
                    autoCollapseOnComplete
                    collapseSignal={clock >= T.plan}
                  />
                </Highlight>
              ) : null}

              {clock >= T.plan ? (
                <Highlight {...guideProps("plan")}>
                  <PlanTracker steps={planSteps} title="Plan" defaultOpen />
                </Highlight>
              ) : null}

              {clock >= T.tool1 ? (
                <Highlight {...guideProps("tools")}>
                  <div className="demo-tools">
                    {scenario.tools.map((t, i) => {
                      const appear = i === 0 ? T.tool1 : T.tool2;
                      const doneAt = i === 0 ? T.tool1done : T.tool2done;
                      if (clock < appear) return null;
                      const done = clock >= doneAt;
                      return (
                        <div className="demo-appear" key={t.name}>
                          <ToolCallCard
                            call={{
                              id: t.name,
                              name: t.name,
                              status: done ? "done" : "running",
                              args: { ...t.args, target: t.target },
                              output: done ? t.output : undefined,
                              durationMs: done ? t.ms : null,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </Highlight>
              ) : null}

              {clock >= T.answer ? (
                <Highlight {...guideProps("streaming")}>
                  <div className="demo-appear">
                    <StreamingMessage
                      content={
                        answerStreaming ? scenario.answer.slice(0, answerLen) : scenario.answer
                      }
                      isStreaming={answerStreaming}
                    />
                  </div>
                </Highlight>
              ) : null}

              {clock >= GATE ? (
                <Highlight {...guideProps("approval")}>
                  <div className={"demo-gate demo-appear" + (atGate ? " demo-gate--waiting" : "")}>
                    {atGate ? (
                      <p className="demo-gate__prompt">
                        <HandPalmIcon size={15} aria-hidden="true" /> Your turn: approve, edit, or
                        deny.
                      </p>
                    ) : null}
                    <ApprovalCard
                      key={scenario.id + "-" + runId}
                      request={{
                        id: "gate-" + scenario.id,
                        tool_name: scenario.gate.tool,
                        title: scenario.gate.title,
                        description: scenario.gate.description,
                        args: editedArgs ?? scenario.gate.args,
                        editable_fields: scenario.gate.editable,
                      }}
                      {...(decision
                        ? { decision: decision === "denied" ? "denied" : "approved" }
                        : {})}
                      onApprove={(args) => decide(args ? "edited" : "approved", args)}
                      allowDenialReason={false}
                      onDeny={() => decide("denied")}
                    />
                  </div>
                </Highlight>
              ) : null}

              {decision !== null && decision !== "denied" && postClock >= POST.act ? (
                <div className="demo-appear">
                  <ToolCallCard
                    call={{
                      id: scenario.pushTool.name,
                      name: scenario.pushTool.name,
                      status: postClock >= POST.artifact ? "done" : "running",
                      args: editedArgs ?? scenario.pushTool.args,
                      output: postClock >= POST.artifact ? scenario.pushTool.output : undefined,
                      durationMs: postClock >= POST.artifact ? scenario.pushTool.ms : null,
                    }}
                  />
                </div>
              ) : null}

              {decision !== null && postClock >= POST.artifact ? (
                <Highlight {...guideProps("artifact")}>
                  <div className="demo-appear demo-artifact">
                    <ArtifactPane
                      artifacts={[
                        {
                          id: scenario.artifact.filename,
                          title: scenario.artifact.title,
                          filename: scenario.artifact.filename,
                          kind: scenario.artifact.kind,
                          content: scenario.artifact.content,
                        },
                      ]}
                      open={artifactOpen}
                      onOpenChange={setArtifactOpen}
                      resizable={false}
                    />
                  </div>
                </Highlight>
              ) : null}

              {decision !== null && postClock >= POST.done ? (
                <div className="demo-appear">
                  <StreamingMessage content={scenario.done[decision]} isStreaming={false} />
                </div>
              ) : null}

              {followUps.map((f) => (
                <div key={f.id} className="demo-followup">
                  <div className="agent-window__user demo-user">
                    <span className="agent-window__role">You</span>
                    <div className="agent-window__bubble">{f.prompt}</div>
                  </div>
                  <div className="demo-appear">
                    <StreamingMessage content={f.reply} isStreaming={false} />
                  </div>
                </div>
              ))}

              {finished ? (
                <div className="demo-finished demo-appear" role="status">
                  <div>
                    <p className="demo-finished__title">
                      Run finished ·{" "}
                      {decision === "denied"
                        ? "denied by you"
                        : decision === "edited"
                          ? "approved with edits"
                          : "approved"}
                    </p>
                  </div>
                  <div className="demo-finished__actions">
                    <button
                      type="button"
                      className="btn-chassis btn-chassis--primary btn-chassis--sm"
                      onClick={() => start()}
                    >
                      <ArrowClockwiseIcon size={14} aria-hidden="true" />
                      Replay
                    </button>
                    <button
                      type="button"
                      className="btn-chassis btn-chassis--outline btn-chassis--sm"
                      onClick={() => setPhase("pick")}
                    >
                      Try another scenario
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="demo-composer">
            <Composer
              placeholder={
                finished ? "Ask a follow-up or replay above…" : "Wait for the run or type a note…"
              }
              onSend={(payload) => {
                const text = payload.content.trim();
                if (!text) return;
                setFollowUps((prev) => [
                  ...prev,
                  {
                    id: String(Date.now()),
                    prompt: text,
                    reply:
                      "This browser demo runs scripted scenarios offline. Replay above to try another decision, or connect a live FastAPI backend from `examples/backends`.",
                  },
                ]);
              }}
            />
          </div>
        </div>

        <aside className="demo-rail" aria-label="Guided tour">
          <p className="demo-rail__head">Guided tour</p>
          <ol className="demo-rail__list">
            {GUIDE.map((g, i) => {
              const active = guideKey === g.key;
              const done = reached.has(g.key) && !active;
              return (
                <li
                  key={g.key}
                  className="demo-rail__item"
                  data-active={active ? "true" : undefined}
                  data-done={done ? "true" : undefined}
                >
                  <span className="demo-rail__num" aria-hidden="true">
                    {done ? <CheckIcon size={11} weight="bold" /> : i + 1}
                  </span>
                  <div className="demo-rail__copy">
                    <span className="demo-rail__label">{g.label}</span>
                    <span className="demo-rail__comp">{g.component}</span>
                  </div>
                  <Link
                    href={"/components/" + g.slug}
                    className="demo-rail__code"
                    aria-label={"See code for " + g.component}
                    title={"See code for " + g.component}
                  >
                    <CodeIcon size={14} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ol>
          <p className="demo-rail__foot">
            {atGate
              ? "The run is paused until you decide."
              : finished
                ? "Replay at any speed, or try another scenario."
                : guideOn
                  ? "Each component is highlighted as it appears."
                  : "Guided tips are off. Press Guide to turn them back on."}
          </p>
        </aside>
      </div>
    </div>
  );
}
