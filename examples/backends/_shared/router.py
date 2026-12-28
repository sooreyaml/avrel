"""Shared FastAPI router exposing the Avrel HTTP + SSE + WS contract (AVR-015)."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
from collections.abc import AsyncIterator
from typing import Any

from avrel_protocol import (
    HitlSubmitAction,
    RunCancelAction,
    RunCreateAction,
    RunSteerAction,
    parse_action,
)
from fastapi import APIRouter, FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from _shared.runtime import RunContext, RuntimeAdapter
from _shared.sse import sse_event_stream, sse_response
from _shared.store import AvrelRunStore


class AvrelRuntime:
    """Binds a runtime adapter to a run store and drives runs as asyncio tasks."""

    def __init__(
        self,
        adapter: RuntimeAdapter,
        *,
        store: AvrelRunStore | None = None,
        keepalive_seconds: float = 15.0,
        mode: str | None = None,
    ) -> None:
        self.adapter = adapter
        self.store = store or AvrelRunStore()
        self.keepalive_seconds = keepalive_seconds
        self.mode = mode or os.environ.get("AVREL_MODE", "mock")

    def start_run(self, action: RunCreateAction) -> dict[str, str]:
        run = self.store.create_run(
            action.thread_id,
            action.message.id,
            action.message.content,
            action.metadata,
        )
        delay = float(run.metadata.get("mock_delay_ms", 0) or 0) / 1000
        ctx = RunContext(self.store, run, delay=delay)
        run.task = asyncio.create_task(self._drive(ctx))
        return {"run_id": run.run_id, "thread_id": run.thread_id}

    async def _drive(self, ctx: RunContext) -> None:
        run = ctx.run
        try:
            await self.adapter.execute(ctx)
        except asyncio.CancelledError:
            if not run.finished:
                self.store.emit(run.run_id, "run.end", {"status": "cancelled"})
        except Exception as exc:
            if not run.finished:
                self.store.emit(
                    run.run_id,
                    "run.error",
                    {
                        "code": "runtime_error",
                        "message": str(exc) or type(exc).__name__,
                        "recoverable": False,
                    },
                )
        finally:
            if not run.finished:
                status = "cancelled" if run.cancel_requested else "completed"
                self.store.emit(run.run_id, "run.end", {"status": status})

    def submit_hitl(
        self, request_id: str, action: HitlSubmitAction, idempotency_key: str | None
    ) -> tuple[int, dict[str, Any]]:
        response: dict[str, Any] = {"decision": action.decision}
        if action.edited_args is not None:
            response["edited_args"] = action.edited_args
        if action.answers is not None:
            response["answers"] = action.answers
        outcome, event = self.store.resolve_hitl(
            request_id, response, idempotency_key=idempotency_key
        )
        if outcome == "ok" and event is not None:
            return 200, {
                "status": "accepted",
                "request_id": request_id,
                "event_id": event["event_id"],
            }
        if outcome == "not_found":
            return 404, {"status": "not_found", "request_id": request_id}
        if outcome == "invalid":
            return 422, {
                "status": "invalid",
                "request_id": request_id,
                "detail": "Idempotency-Key must be a non-empty string",
            }
        return 409, {
            "status": "conflict",
            "request_id": request_id,
            "detail": "HITL request already resolved or stale",
        }

    def cancel(self, run_id: str) -> tuple[int, dict[str, Any]]:
        if self.store.get(run_id) is None:
            return 404, {"status": "not_found", "run_id": run_id}
        if not self.store.request_cancel(run_id):
            return 409, {"status": "conflict", "run_id": run_id, "detail": "run already finished"}
        return 202, {"status": "cancelling", "run_id": run_id}

    def steer(self, run_id: str, action: RunSteerAction) -> tuple[int, dict[str, Any]]:
        run = self.store.get(run_id)
        if run is None:
            return 404, {"status": "not_found", "run_id": run_id}
        if run.finished:
            return 409, {"status": "conflict", "run_id": run_id}
        run.steering.append(action.instruction)
        return 202, {"status": "accepted", "run_id": run_id}


def _validation_error(exc: Exception) -> JSONResponse:
    return JSONResponse({"status": "invalid", "detail": str(exc)}, status_code=422)


async def _json_body(request: Request) -> Any:
    raw = await request.body()
    if not raw:
        return {}
    return json.loads(raw)


def create_avrel_router(runtime: AvrelRuntime) -> APIRouter:
    router = APIRouter()
    store = runtime.store

    @router.get("/healthz")
    @router.get("/health")
    async def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "runtime": runtime.adapter.name,
            "mode": runtime.mode,
            "protocol_version": 1,
        }

    @router.post("/avrel/runs")
    async def create_run(request: Request) -> JSONResponse:
        try:
            body = await _json_body(request)
            if isinstance(body, dict) and "type" not in body:
                body = {"type": "run.create", **body}
            action = parse_action(body)
        except (ValidationError, ValueError) as exc:
            return _validation_error(exc)
        if not isinstance(action, RunCreateAction):
            return JSONResponse(
                {"status": "invalid", "detail": "expected run.create"}, status_code=422
            )
        return JSONResponse(runtime.start_run(action), status_code=201)

    @router.get("/avrel/runs/{run_id}/stream")
    async def stream(run_id: str, request: Request) -> Any:
        run = store.get(run_id)
        if run is None:
            return JSONResponse({"status": "not_found"}, status_code=404)
        last_event_id = request.headers.get("last-event-id") or request.query_params.get(
            "last_event_id"
        )
        return sse_response(
            sse_event_stream(
                store, run, last_event_id, request, keepalive_seconds=runtime.keepalive_seconds
            )
        )

    @router.post("/avrel/hitl/{request_id}")
    async def submit_hitl(request_id: str, request: Request) -> JSONResponse:
        try:
            body = await _json_body(request)
            if isinstance(body, dict):
                body = {**body, "type": "hitl.submit", "request_id": request_id}
            action = parse_action(body)
        except (ValidationError, ValueError) as exc:
            return _validation_error(exc)
        if not isinstance(action, HitlSubmitAction):  # pragma: no cover - guarded by type injection
            return JSONResponse({"status": "invalid"}, status_code=422)
        status, payload = runtime.submit_hitl(
            request_id, action, request.headers.get("idempotency-key")
        )
        return JSONResponse(payload, status_code=status)

    @router.post("/avrel/runs/{run_id}/cancel")
    async def cancel(run_id: str) -> JSONResponse:
        status, payload = runtime.cancel(run_id)
        return JSONResponse(payload, status_code=status)

    @router.post("/avrel/runs/{run_id}/steer")
    async def steer(run_id: str, request: Request) -> JSONResponse:
        try:
            body = await _json_body(request)
            if isinstance(body, dict):
                body = {**body, "type": "run.steer", "run_id": run_id}
            action = parse_action(body)
        except (ValidationError, ValueError) as exc:
            return _validation_error(exc)
        if not isinstance(action, RunSteerAction):  # pragma: no cover
            return JSONResponse({"status": "invalid"}, status_code=422)
        status, payload = runtime.steer(run_id, action)
        return JSONResponse(payload, status_code=status)

    @router.websocket("/avrel/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        await _serve_ws(runtime, websocket)

    return router


async def _serve_ws(runtime: AvrelRuntime, websocket: WebSocket) -> None:
    store = runtime.store
    thread_id = websocket.query_params.get("thread_id")
    await websocket.accept()
    if not thread_id:
        await websocket.close(code=4400)
        return
    send_lock = asyncio.Lock()

    async def send(payload: dict[str, Any]) -> None:
        async with send_lock:
            await websocket.send_text(
                json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
            )

    last_event_id = websocket.query_params.get("last_event_id")

    queues: dict[str, asyncio.Queue[dict[str, Any] | None]] = {}
    pumps: list[asyncio.Task[None]] = []
    sent_ids: set[str] = set()

    async def send_event(event: dict[str, Any]) -> None:
        event_id = str(event["event_id"])
        if event_id in sent_ids:
            return
        sent_ids.add(event_id)
        await send(event)

    async def pump(run_id: str, queue: asyncio.Queue[dict[str, Any] | None]) -> None:
        while True:
            item = await queue.get()
            if item is None:
                return
            await send_event(item)

    def follow(run_id: str) -> None:
        run = store.get(run_id)
        if run is None or run_id in queues:
            return
        # Subscribe first, then snapshot the buffer, so no event falls between replay and live tail.
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        if not run.finished:
            run.subscribers.add(queue)
        queues[run_id] = queue
        for event in list(run.events):
            queue.put_nowait(event)
        if run.finished:
            queue.put_nowait(None)
        pumps.append(asyncio.create_task(pump(run_id, queue)))

    if last_event_id is not None:
        thread_events: list[dict[str, Any]] = []
        for rid in store.thread_runs.get(thread_id, []):
            thread_events.extend(store.runs[rid].events)
        for index, event in enumerate(thread_events):
            if event["event_id"] == last_event_id:
                sent_ids.update(str(e["event_id"]) for e in thread_events[: index + 1])
                break

    for run_id in store.thread_runs.get(thread_id, []):
        follow(run_id)

    try:
        while True:
            try:
                raw = await websocket.receive_text()
            except WebSocketDisconnect:
                return
            try:
                data = json.loads(raw)
                action = parse_action(data)
            except (ValidationError, ValueError):
                await send({"type": "error", "status": 422, "message": "invalid action"})
                continue
            kind = action.type
            if kind == "ping":
                await send({"type": "pong", "ts": action.ts})  # type: ignore[union-attr]
            elif kind == "pong":
                continue
            elif isinstance(action, RunCreateAction):
                if action.thread_id != thread_id:
                    await send({"type": "error", "status": 422, "message": "thread_id mismatch"})
                    continue
                created = runtime.start_run(action)
                follow(created["run_id"])
                await send({"type": "run.created", **created})
            elif isinstance(action, HitlSubmitAction):
                status, payload = runtime.submit_hitl(action.request_id, action, action.request_id)
                ack = {k: v for k, v in payload.items() if k != "event_id"}
                await send({"type": "hitl.ack", **ack, "status": status})
            elif isinstance(action, RunCancelAction):
                status, payload = runtime.cancel(action.run_id)
                if status >= 400:
                    await send({"type": "error", **payload, "status": status})
            elif isinstance(action, RunSteerAction):
                status, payload = runtime.steer(action.run_id, action)
                if status >= 400:
                    await send({"type": "error", **payload, "status": status})
    finally:
        for task in pumps:
            task.cancel()
        for run_id, queue in queues.items():
            run = store.get(run_id)
            if run is not None:
                run.subscribers.discard(queue)
        for task in pumps:
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task


def create_app(adapter: RuntimeAdapter, *, keepalive_seconds: float = 15.0) -> FastAPI:
    runtime = AvrelRuntime(adapter, keepalive_seconds=keepalive_seconds)

    @contextlib.asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        for run in list(runtime.store.runs.values()):
            if run.task is not None and not run.task.done():
                run.task.cancel()

    app = FastAPI(title=f"Avrel reference backend: {adapter.name}", lifespan=lifespan)
    app.state.avrel = runtime
    app.include_router(create_avrel_router(runtime))
    configured = os.environ.get("AVREL_CORS_ORIGINS")
    origins = (
        [origin.strip().rstrip("/") for origin in configured.split(",") if origin.strip()]
        if configured is not None
        else ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next: Any) -> Any:
        response = await call_next(request)
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault(
            "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
        )
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Last-Event-ID", "Idempotency-Key", "Authorization"],
        expose_headers=["Content-Type", "X-Accel-Buffering"],
    )
    return app
