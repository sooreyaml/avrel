"""Runtime interface shared by the four reference backends (AVR-015)."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Protocol

from _shared.ids import new_id
from _shared.store import AvrelRunStore, RunRecord


@dataclass
class NativeChunk:
    """A runtime-native streaming chunk, normalised to Avrel events by each backend adapter."""

    kind: str
    data: dict[str, Any]


class RunContext:
    """Per-run helper for adapters: emit canonical events, await HITL, observe cancellation."""

    def __init__(self, store: AvrelRunStore, run: RunRecord, *, delay: float = 0.0) -> None:
        self.store = store
        self.run = run
        self.delay = delay
        self.message_id = new_id("msg")

    @property
    def run_id(self) -> str:
        return self.run.run_id

    @property
    def thread_id(self) -> str:
        return self.run.thread_id

    @property
    def cancelled(self) -> bool:
        return self.run.cancel_requested

    async def emit(
        self,
        type_: str,
        payload: dict[str, Any],
        *,
        run_id: str | None = None,
        parent_run_id: str | None = None,
    ) -> dict[str, Any]:
        if self.delay > 0:
            await asyncio.sleep(self.delay)
        return self.store.emit(
            self.run.run_id,
            type_,
            payload,
            parent_run_id=parent_run_id,
            event_run_id=run_id,
        )

    async def request_approval(
        self,
        *,
        tool_name: str,
        args: dict[str, Any],
        call_id: str | None = None,
        title: str | None = None,
        description: str | None = None,
        editable_fields: list[str] | None = None,
    ) -> dict[str, Any]:
        """Open an approval gate, emit `hitl.approval_request`, and await the single resolution."""
        request_id = new_id("hitl")
        self.store.open_hitl(self.run.run_id, request_id, "approval")
        payload: dict[str, Any] = {"request_id": request_id, "tool_name": tool_name, "args": args}
        if call_id is not None:
            payload["call_id"] = call_id
        if title is not None:
            payload["title"] = title
        if description is not None:
            payload["description"] = description
        if editable_fields is not None:
            payload["editable_fields"] = editable_fields
        await self.emit("hitl.approval_request", payload)
        return await self.store.wait_for_hitl(request_id)

    async def pause(self, seconds: float) -> None:
        await asyncio.sleep(seconds)


class RuntimeAdapter(Protocol):
    """Implemented by each reference backend."""

    name: str

    def stream(self, ctx: RunContext) -> AsyncIterator[NativeChunk]:
        """Yield runtime-native chunks for the run (mock or live)."""
        ...

    async def execute(self, ctx: RunContext) -> None:
        """Drive the run to completion, emitting canonical events through `ctx`."""
        ...


LiveRunner = Callable[[RunContext], Awaitable[None]]
