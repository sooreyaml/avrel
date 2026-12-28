"use client";

import { Button, Checkbox, Select } from "@avrel/ui/primitives";
import { StatusBadge, type StatusTone } from "@avrel/ui/primitives";
import type { PlaybackSpeed, PlaybackStatus, ReplaySnapshot } from "../lib/replay-controller";

const LABELS: Record<PlaybackStatus, { label: string; tone: StatusTone }> = {
  ready: { label: "Ready", tone: "neutral" },
  playing: { label: "Playing", tone: "running" },
  paused: { label: "Paused", tone: "neutral" },
  awaiting_input: { label: "Waiting for your input", tone: "warn" },
  reconnecting: { label: "Reconnecting", tone: "warn" },
  completed: { label: "Completed", tone: "success" },
};

export function ReplayBar({
  state,
  onPlay,
  onPause,
  onStep,
  onReset,
  onSpeed,
  onInteractive,
  onReconnectSimulation,
  onRecordedResponse,
}: {
  state: ReplaySnapshot;
  onPlay: () => void;
  onPause: () => void;
  onStep: () => void;
  onReset: () => void;
  onSpeed: (speed: PlaybackSpeed) => void;
  onInteractive: (enabled: boolean) => void;
  onReconnectSimulation: (enabled: boolean) => void;
  onRecordedResponse: () => void;
}) {
  const label = LABELS[state.status];
  const finished = state.status === "completed";
  const active = state.status === "playing" || state.status === "reconnecting";
  return (
    <section
      className="replay-bar"
      aria-label="Replay controls"
      data-testid="replay-bar"
      data-status={state.status}
    >
      <div className="replay-bar__controls">
        {active ? (
          <Button variant="primary" onClick={onPause}>
            Pause
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={onPlay}
            disabled={finished || state.status === "awaiting_input"}
          >
            {state.status === "paused" ? "Resume" : "Play"}
          </Button>
        )}
        <Button onClick={onStep} disabled={finished || state.status === "awaiting_input"}>
          Step
        </Button>
        <Button onClick={onReset}>Reset</Button>
        <label className="replay-bar__speed" htmlFor="replay-speed">
          <span>Speed</span>
          <Select
            id="replay-speed"
            value={String(state.speed)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v === 0.5 || v === 1 || v === 2) onSpeed(v);
            }}
          >
            <option value="0.5">0.5x</option>
            <option value="1">1x</option>
            <option value="2">2x</option>
          </Select>
        </label>
        <span data-testid="replay-status">
          <StatusBadge tone={label.tone} pulse={active}>
            {label.label}
          </StatusBadge>
        </span>
      </div>
      <div className="replay-bar__progress">
        <progress max={state.length} value={state.position} aria-label="Replay progress" />
        <span data-testid="replay-progress">
          {state.position} / {state.length} events
        </span>
      </div>
      <div className="replay-bar__options">
        <label className="replay-bar__check" htmlFor="replay-interactive">
          <Checkbox
            id="replay-interactive"
            checked={state.interactive}
            onCheckedChange={(v) => onInteractive(v === true)}
          />
          <span>Pause for my input</span>
        </label>
        <label className="replay-bar__check" htmlFor="replay-reconnect">
          <Checkbox
            id="replay-reconnect"
            checked={state.simulateReconnect}
            onCheckedChange={(v) => onReconnectSimulation(v === true)}
          />
          <span>Simulate reconnect</span>
        </label>
        {state.status === "awaiting_input" ? (
          <Button size="sm" onClick={onRecordedResponse}>
            Use recorded response
          </Button>
        ) : null}
      </div>
    </section>
  );
}
