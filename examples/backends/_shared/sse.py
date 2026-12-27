"""SSE framing and streaming response helpers (AVR-015)."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from starlette.requests import Request
from starlette.responses import StreamingResponse

from _shared.store import AvrelRunStore, RunRecord

SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
    "Connection": "keep-alive",
}

KEEPALIVE_COMMENT = ": keepalive\n\n"


def format_sse(event: dict[str, Any]) -> str:
    data = json.dumps(event, separators=(",", ":"), ensure_ascii=False)
    return f"id: {event['event_id']}\nevent: {event['type']}\ndata: {data}\n\n"


async def sse_event_stream(
    store: AvrelRunStore,
    run: RunRecord,
    last_event_id: str | None,
    request: Request,
    *,
    keepalive_seconds: float = 15.0,
) -> AsyncIterator[str]:
    """Replay buffered events after `Last-Event-ID`, then tail live events with keepalives."""
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
    # Subscribe before snapshotting so nothing is lost between replay and the live tail.
    if not run.finished:
        run.subscribers.add(queue)
    try:
        replay = store.events_after(run, last_event_id)
        replayed = {e["event_id"] for e in replay}
        for event in replay:
            yield format_sse(event)
        if run.finished:
            return
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=keepalive_seconds)
            except TimeoutError:
                if await request.is_disconnected():
                    return
                yield KEEPALIVE_COMMENT
                continue
            if item is None:
                return
            if item["event_id"] in replayed:
                continue
            yield format_sse(item)
    finally:
        run.subscribers.discard(queue)


def sse_response(iterator: AsyncIterator[str]) -> StreamingResponse:
    return StreamingResponse(
        iterator,
        media_type="text/event-stream; charset=utf-8",
        headers=SSE_HEADERS,
    )
