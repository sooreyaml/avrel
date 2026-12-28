"""In-memory run store: sequencing, replay buffers and single-resolution HITL gates (AVR-015)."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from avrel_protocol import AvrelEvent, parse_event

from _shared.ids import new_id, new_ulid

HitlOutcome = Literal["ok", "conflict", "not_found", "invalid"]

TERMINAL_TYPES = frozenset({"run.end", "run.error"})


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


@dataclass
class HitlGate:
    request_id: str
    run_id: str
    kind: str
    future: asyncio.Future[dict[str, Any]]
    resolved: bool = False
    response: dict[str, Any] | None = None
    idempotency_key: str | None = None
    event: dict[str, Any] | None = None


@dataclass
class RunRecord:
    run_id: str
    thread_id: str
    message_id: str
    message: str
    metadata: dict[str, Any]
    seq: int = 0
    events: deque[dict[str, Any]] = field(default_factory=deque)
    finished: bool = False
    cancel_requested: bool = False
    task: asyncio.Task[None] | None = None
    steering: list[str] = field(default_factory=list)
    subscribers: set[asyncio.Queue[dict[str, Any] | None]] = field(default_factory=set)
    hitl: dict[str, HitlGate] = field(default_factory=dict)
    truncated: bool = False


class AvrelRunStore:
    """Per-process store shared by the SSE and WebSocket endpoints of one backend."""

    def __init__(self, *, buffer_size: int = 2000) -> None:
        self.buffer_size = buffer_size
        self.runs: dict[str, RunRecord] = {}
        self.thread_runs: dict[str, list[str]] = {}
        self._hitl_index: dict[str, str] = {}
        self._lock = asyncio.Lock()

    # -- runs -----------------------------------------------------------------
    def create_run(
        self, thread_id: str, message_id: str, message: str, metadata: dict[str, Any] | None
    ) -> RunRecord:
        run = RunRecord(
            run_id=new_id("run"),
            thread_id=thread_id,
            message_id=message_id,
            message=message,
            metadata=dict(metadata or {}),
            events=deque(maxlen=self.buffer_size),
        )
        self.runs[run.run_id] = run
        self.thread_runs.setdefault(thread_id, []).append(run.run_id)
        return run

    def get(self, run_id: str) -> RunRecord | None:
        return self.runs.get(run_id)

    # -- events ---------------------------------------------------------------
    def emit(
        self,
        run_id: str,
        type_: str,
        payload: dict[str, Any],
        *,
        parent_run_id: str | None = None,
        event_run_id: str | None = None,
    ) -> dict[str, Any]:
        """Append a validated canonical event to the run log and fan it out to subscribers.

        `event_run_id` lets a parent run log carry child-run events (nested subagents) while the
        sequence stays monotonic per envelope `run_id`.
        """
        run = self.runs[run_id]
        envelope_run = event_run_id or run_id
        seq = self._next_seq(run, envelope_run)
        raw: dict[str, Any] = {
            "v": 1,
            "event_id": new_ulid(),
            "seq": seq,
            "ts": utc_now_iso(),
            "thread_id": run.thread_id,
            "run_id": envelope_run,
            "type": type_,
            "payload": payload,
        }
        if parent_run_id is not None:
            raw["parent_run_id"] = parent_run_id
        event: AvrelEvent = parse_event(raw)
        data = event.model_dump(mode="json", exclude_none=True)
        if len(run.events) == run.events.maxlen:
            run.truncated = True
        run.events.append(data)
        if envelope_run == run_id and type_ in TERMINAL_TYPES:
            run.finished = True
        for queue in list(run.subscribers):
            queue.put_nowait(data)
        if run.finished:
            for queue in list(run.subscribers):
                queue.put_nowait(None)
        return data

    def _next_seq(self, run: RunRecord, envelope_run: str) -> int:
        if envelope_run == run.run_id:
            run.seq += 1
            return run.seq
        last = 0
        for event in run.events:
            if event["run_id"] == envelope_run:
                last = max(last, int(event["seq"]))
        return last + 1

    def events_after(self, run: RunRecord, last_event_id: str | None) -> list[dict[str, Any]]:
        """Events strictly after `last_event_id` (all buffered events when unknown/None)."""
        events = list(run.events)
        if last_event_id is None:
            return events
        for index, event in enumerate(events):
            if event["event_id"] == last_event_id:
                return events[index + 1 :]
        return events

    def thread_events_after(
        self, thread_id: str, last_event_id: str | None
    ) -> list[dict[str, Any]]:
        ordered: list[dict[str, Any]] = []
        for run_id in self.thread_runs.get(thread_id, []):
            ordered.extend(self.runs[run_id].events)
        if last_event_id is None:
            return []
        for index, event in enumerate(ordered):
            if event["event_id"] == last_event_id:
                return ordered[index + 1 :]
        return []

    async def subscribe(
        self, run: RunRecord, last_event_id: str | None
    ) -> AsyncIterator[dict[str, Any] | None]:
        """Yield replayed events, then live events until the run finishes.

        `None` is yielded as a keepalive tick marker only via timeout handling by callers; this
        iterator yields `None` once when the run is finished.
        """
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        replay = self.events_after(run, last_event_id)
        finished_at_subscribe = run.finished
        if not finished_at_subscribe:
            run.subscribers.add(queue)
        try:
            for event in replay:
                yield event
            if finished_at_subscribe:
                yield None
                return
            replayed_ids = {e["event_id"] for e in replay}
            while True:
                item = await queue.get()
                if item is None:
                    yield None
                    return
                if item["event_id"] in replayed_ids:
                    continue
                yield item
        finally:
            run.subscribers.discard(queue)

    # -- HITL -----------------------------------------------------------------
    def open_hitl(self, run_id: str, request_id: str, kind: str) -> HitlGate:
        run = self.runs[run_id]
        gate = HitlGate(
            request_id=request_id,
            run_id=run_id,
            kind=kind,
            future=asyncio.get_running_loop().create_future(),
        )
        run.hitl[request_id] = gate
        self._hitl_index[request_id] = run_id
        return gate

    async def wait_for_hitl(self, request_id: str) -> dict[str, Any]:
        """Await the single resolution of a HITL gate."""
        run_id = self._hitl_index[request_id]
        gate = self.runs[run_id].hitl[request_id]
        return await asyncio.shield(gate.future)

    def resolve_hitl(
        self,
        request_id: str,
        response: dict[str, Any],
        *,
        idempotency_key: str | None = None,
    ) -> tuple[HitlOutcome, dict[str, Any] | None]:
        """Resolve a pending gate exactly once; duplicates/stale requests get `conflict`."""
        run_id = self._hitl_index.get(request_id)
        if run_id is None:
            return "not_found", None
        normalized_key: str | None = None
        if idempotency_key is not None:
            normalized_key = idempotency_key.strip()
            if not normalized_key:
                return "invalid", None
        run = self.runs[run_id]
        gate = run.hitl[request_id]
        if gate.resolved:
            if (
                normalized_key is not None
                and gate.idempotency_key == normalized_key
                and gate.response == response
                and gate.event is not None
            ):
                return "ok", gate.event
            return "conflict", None
        if run.finished or run.cancel_requested:
            return "conflict", None
        gate.resolved = True
        gate.response = response
        gate.idempotency_key = normalized_key
        if not gate.future.done():
            gate.future.set_result(response)
        payload = {"request_id": request_id, **response}
        event = self.emit(run_id, "hitl.response", payload)
        gate.event = event
        return "ok", event

    # -- cancellation ---------------------------------------------------------
    def request_cancel(self, run_id: str) -> bool:
        run = self.runs.get(run_id)
        if run is None or run.finished:
            return False
        run.cancel_requested = True
        for gate in run.hitl.values():
            if not gate.resolved and not gate.future.done():
                gate.future.cancel()
        if run.task is not None and not run.task.done():
            run.task.cancel()
        return True
