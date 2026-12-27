"use client";

import {
  AvrelProvider,
  createAvrelStore,
  createSseTransport,
  createWsTransport,
  type AvrelStore,
  type AvrelTransport,
} from "@avrel/adapters";
import { Button } from "@avrel/ui/primitives";
import { ErrorBanner } from "@avrel/ui/primitives";
import { ThreadSidebar } from "@avrel/ui/thread-sidebar";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  checkBackend,
  normalizeBackendUrl,
  probeWebSocket,
  resolveBackendUrl,
  type LiveTransport,
} from "../lib/backend";
import { ReplayController, type PlaybackSpeed } from "../lib/replay-controller";
import {
  parseTrace,
  resolveScenario,
  SCENARIOS,
  SCENARIO_IDS,
  type ScenarioId,
  type ScenarioTrace,
} from "../lib/scenarios";
import { AgentView } from "./agent-view";
import { BackendSwitcher, type ConnectionView } from "./backend-switcher";
import { ReplayBar } from "./replay-bar";
import { useRuntimeConfig } from "./shell";

interface ReplaySession {
  kind: "replay";
  key: number;
  scenario: ScenarioId;
  controller: ReplayController;
  store: AvrelStore;
  threadId: string;
}
interface LiveSession {
  kind: "live";
  key: number;
  transport: AvrelTransport;
  store: AvrelStore;
  threadId: string;
}
type Session = ReplaySession | LiveSession;

interface Preferences {
  speed: PlaybackSpeed;
  interactive: boolean;
  simulateReconnect: boolean;
}

let sessionCounter = 0;
const BACKEND_STORAGE = "avrel-showcase-backend";

function newThreadId(): string {
  return (
    "thr_showcase_" +
    (globalThis.crypto?.randomUUID?.() ??
      String(Date.now()) + "_" + Math.random().toString(36).slice(2))
  );
}

function createReplaySession(
  parsed: Map<ScenarioId, ReturnType<typeof parseTrace>>,
  scenario: ScenarioId,
  autoplay: boolean,
  preferences: Preferences,
): ReplaySession {
  const events = parsed.get(scenario) ?? [];
  const controller = new ReplayController(events, preferences);
  if (autoplay) controller.play();
  sessionCounter += 1;
  return {
    kind: "replay",
    key: sessionCounter,
    scenario,
    controller,
    store: createAvrelStore(),
    threadId: events[0]?.thread_id ?? "thr_replay",
  };
}

export function Workspace({
  traces,
  initialScenario,
}: {
  traces: ScenarioTrace[];
  initialScenario?: string;
}) {
  const config = useRuntimeConfig();
  const parsed = useMemo(() => {
    const map = new Map<ScenarioId, ReturnType<typeof parseTrace>>();
    for (const trace of traces) map.set(trace.id, parseTrace(trace));
    return map;
  }, [traces]);

  const preferences = useRef<Preferences>({
    speed: 1,
    interactive: true,
    simulateReconnect: false,
  });

  function makeReplay(
    scenario: ScenarioId,
    autoplay = false,
    initialPreferences?: Preferences,
  ): ReplaySession {
    return createReplaySession(
      parsed,
      scenario,
      autoplay,
      initialPreferences ?? preferences.current,
    );
  }

  const [scenario, setScenario] = useState<ScenarioId>(() => resolveScenario(initialScenario));
  const [session, setSession] = useState<Session>(() =>
    createReplaySession(parsed, resolveScenario(initialScenario), false, {
      speed: 1,
      interactive: true,
      simulateReconnect: false,
    }),
  );
  const [connection, setConnection] = useState<ConnectionView>({ kind: "replay" });
  const [url, setUrl] = useState("http://localhost:8000");
  const [urlTouched, setUrlTouched] = useState(false);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [transport, setTransport] = useState<LiveTransport>("sse");
  const [liveError, setLiveError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSavedUrl(window.localStorage.getItem(BACKEND_STORAGE));
    } catch {
      // Ignore unavailable storage.
    }
    return () => request.current?.abort();
  }, []);

  const displayedUrl = urlTouched ? url : resolveBackendUrl(null, savedUrl, config.backendUrl);

  function selectScenario(next: ScenarioId, autoplay = false) {
    request.current?.abort();
    request.current = null;
    setScenario(next);
    setConnection({ kind: "replay" });
    setLiveError(null);
    setSession(makeReplay(next, autoplay));
    const params = new URLSearchParams(window.location.search);
    params.set("scenario", next);
    window.history.replaceState(null, "", window.location.pathname + "?" + params.toString());
  }

  function rememberPreferences(controller: ReplayController) {
    const s = controller.getSnapshot();
    preferences.current = {
      speed: s.speed,
      interactive: s.interactive,
      simulateReconnect: s.simulateReconnect,
    };
  }

  function createLive(baseUrl: string, kind: LiveTransport): LiveSession {
    const threadId = newThreadId();
    const liveTransport =
      kind === "ws"
        ? createWsTransport({ baseUrl, threadId, maxReconnectAttempts: 5 })
        : createSseTransport({ baseUrl, maxReconnectAttempts: 5 });
    sessionCounter += 1;
    return {
      kind: "live",
      key: sessionCounter,
      transport: liveTransport,
      store: createAvrelStore(),
      threadId,
    };
  }

  async function connect() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLiveError(null);
    let baseUrl: string;
    try {
      baseUrl = normalizeBackendUrl(displayedUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid backend URL.";
      setConnection({ kind: "fallback", message });
      setSession(makeReplay(scenario));
      return;
    }
    setConnection({ kind: "checking" });
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const health = await checkBackend(baseUrl, controller.signal);
      if (transport === "ws") await probeWebSocket(baseUrl, newThreadId(), controller.signal);
      if (request.current !== controller || controller.signal.aborted) return;
      setSession(createLive(baseUrl, transport));
      setConnection({ kind: "live", ...health });
      try {
        window.localStorage.setItem(BACKEND_STORAGE, baseUrl);
      } catch {
        // Connection still works without persistence.
      }
    } catch (error) {
      if (request.current !== controller) return;
      const detail = controller.signal.aborted
        ? "The backend connection timed out."
        : error instanceof TypeError
          ? "Unable to reach the backend. Check its URL and CORS settings."
          : error instanceof Error
            ? error.message
            : "Unable to connect to the backend.";
      setConnection({ kind: "fallback", message: detail });
      setSession(makeReplay(scenario));
    } finally {
      clearTimeout(timeout);
    }
  }

  const activeBase = useRef<string>("");
  useEffect(() => {
    if (session.kind === "live") {
      try {
        activeBase.current = normalizeBackendUrl(displayedUrl);
      } catch {
        // Keep the previous valid URL.
      }
    }
  }, [session, displayedUrl]);

  return (
    <div className="workspace">
      <div className="page-heading">
        <p className="eyebrow">Interactive workspace</p>
        <h1>Agent workspace</h1>
        <p className="lead">Replay a recorded agent run or connect to your own Avrel backend.</p>
      </div>
      <BackendSwitcher
        url={displayedUrl}
        onUrlChange={(value) => {
          setUrlTouched(true);
          setUrl(value);
        }}
        transport={transport}
        onTransportChange={(next) => {
          setTransport(next);
          if (connection.kind === "live" || connection.kind === "checking") {
            request.current?.abort();
            request.current = null;
            setConnection({ kind: "replay" });
            setSession(makeReplay(scenario));
          }
        }}
        connection={connection}
        onConnect={() => void connect()}
        onReplay={() => selectScenario(scenario)}
      />
      <div className="workspace__layout">
        <aside className="workspace__sidebar" aria-label="Scenarios">
          <ThreadSidebar
            threads={SCENARIO_IDS.map((id) => ({ id, title: SCENARIOS[id].shortTitle }))}
            activeId={scenario}
            onSelect={(id) => selectScenario(resolveScenario(id))}
            onCreate={() => {
              if (session.kind === "live") {
                try {
                  setLiveError(null);
                  setSession(createLive(normalizeBackendUrl(displayedUrl), transport));
                } catch (error) {
                  setLiveError(error instanceof Error ? error.message : "Invalid backend URL.");
                }
              } else {
                selectScenario(scenario);
              }
            }}
            searchable={false}
            headerSlot={<span className="workspace__sidebar-title">Scenarios</span>}
          />
        </aside>
        <div className="workspace__main">
          <div className="workspace__scenario">
            <div>
              <h2>{session.kind === "live" ? "Live conversation" : SCENARIOS[scenario].title}</h2>
              <p className="muted">
                {session.kind === "live"
                  ? "Messages and decisions are sent directly to the connected backend."
                  : SCENARIOS[scenario].description}
              </p>
            </div>
            {session.kind === "live" ? (
              <Button
                onClick={() => {
                  try {
                    setLiveError(null);
                    setSession(createLive(normalizeBackendUrl(displayedUrl), transport));
                  } catch (error) {
                    setLiveError(error instanceof Error ? error.message : "Invalid backend URL.");
                  }
                }}
              >
                New conversation
              </Button>
            ) : null}
          </div>
          {liveError ? <ErrorBanner>{liveError}</ErrorBanner> : null}
          {session.kind === "replay" ? (
            <ReplaySessionView
              key={session.key}
              session={session}
              onReset={(autoplay) => {
                rememberPreferences(session.controller);
                setSession(makeReplay(session.scenario, autoplay));
              }}
            />
          ) : (
            <AvrelProvider
              key={session.key}
              store={session.store}
              transportInstance={session.transport}
              threadId={session.threadId}
              onError={(error) => setLiveError(error.message)}
            >
              <AgentView mode="live" />
            </AvrelProvider>
          )}
        </div>
      </div>
    </div>
  );
}

function ReplaySessionView({
  session,
  onReset,
}: {
  session: ReplaySession;
  onReset: (autoplay: boolean) => void;
}) {
  const { controller } = session;
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  return (
    <AvrelProvider store={session.store} transportInstance={controller} threadId={session.threadId}>
      <ReplayBar
        state={state}
        onPlay={() => controller.play()}
        onPause={() => controller.pause()}
        onStep={() => controller.step()}
        onReset={() => onReset(false)}
        onSpeed={(speed) => controller.setSpeed(speed)}
        onInteractive={(enabled) => controller.setInteractive(enabled)}
        onReconnectSimulation={(enabled) => controller.setSimulateReconnect(enabled)}
        onRecordedResponse={() => controller.useRecordedResponse()}
      />
      <AgentView
        mode="replay"
        prompt={SCENARIOS[session.scenario].prompt}
        onReplayPrompt={() => {
          if (state.status === "ready") controller.play();
          else onReset(true);
        }}
      />
    </AvrelProvider>
  );
}
