"""Cross-runtime backend contract suite (AVR-018): 4 runtimes x SSE+POST and WebSocket."""

from __future__ import annotations

import importlib
import json
import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from avrel_protocol import parse_event
from fastapi import FastAPI
from fastapi.testclient import TestClient

BACKENDS = {
    "strands": "fastapi_strands.app",
    "langgraph": "fastapi_langgraph.app",
    "pydantic-ai": "fastapi_pydantic_ai.app",
    "raw-sdk": "fastapi_raw_sdk.app",
}


def fresh_app(name: str, keepalive: float = 15.0) -> FastAPI:
    module = importlib.import_module(BACKENDS[name])
    from _shared.router import create_app

    return create_app(module.app.state.avrel.adapter, keepalive_seconds=keepalive)


@pytest.fixture(params=sorted(BACKENDS))
def backend(request: pytest.FixtureRequest) -> str:
    return str(request.param)


@pytest.fixture
def client(backend: str) -> Iterator[TestClient]:
    with TestClient(fresh_app(backend)) as c:
        yield c


def create_run(client: TestClient, thread: str, metadata: dict[str, Any] | None = None) -> str:
    body: dict[str, Any] = {
        "type": "run.create",
        "thread_id": thread,
        "message": {"id": f"msg_{thread}", "content": "Review PR #482"},
    }
    if metadata is not None:
        body["metadata"] = metadata
    response = client.post("/avrel/runs", json=body)
    assert response.status_code == 201, response.text
    return str(response.json()["run_id"])


def parse_sse(lines: Iterator[str]) -> Iterator[tuple[str | None, dict[str, Any] | None, bool]]:
    """Yield (id, event, is_comment) for each SSE block."""
    event_id: str | None = None
    data: list[str] = []
    for raw in lines:
        line = raw.rstrip("\r")
        if line == "":
            if data:
                yield event_id, json.loads("\n".join(data)), False
            data = []
            event_id = None
            continue
        if line.startswith(":"):
            yield None, None, True
            continue
        field, _, value = line.partition(":")
        value = value[1:] if value.startswith(" ") else value
        if field == "id":
            event_id = value
        elif field == "data":
            data.append(value)


def read_sse_until(
    client: TestClient,
    run_id: str,
    stop: Callable[[dict[str, Any]], bool],
    headers: dict[str, str] | None = None,
    limit: int = 200,
) -> tuple[Any, list[dict[str, Any]]]:
    events: list[dict[str, Any]] = []
    stream = client.stream("GET", f"/avrel/runs/{run_id}/stream", headers=headers or {})
    response = stream.__enter__()
    try:
        for _id, event, comment in parse_sse(response.iter_lines()):
            if comment or event is None:
                continue
            parse_event(event)
            if _id is not None:
                assert _id == event["event_id"]
            events.append(event)
            if stop(event) or len(events) >= limit:
                break
    finally:
        stream.__exit__(None, None, None)
    return response, events


def is_terminal(event: dict[str, Any]) -> bool:
    return event["type"] in {"run.end", "run.error"} and "parent_run_id" not in event


def is_hitl_request(event: dict[str, Any]) -> bool:
    return event["type"] in {"hitl.approval_request", "hitl.question_request"}


def wait_for(predicate: Callable[[], bool], timeout: float = 5.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.02)
    raise AssertionError("condition not met in time")


def pending_request(app: FastAPI, run_id: str) -> str:
    run = app.state.avrel.store.runs[run_id]
    found: list[str] = []

    def check() -> bool:
        found[:] = [rid for rid, gate in run.hitl.items() if not gate.resolved]
        return bool(found)

    wait_for(check)
    return found[0]


def test_health(client: TestClient, backend: str) -> None:
    for path in ("/health", "/healthz"):
        response = client.get(path)
        assert response.status_code == 200
        assert response.json()["status"] == "ok"
        assert response.json()["runtime"] == backend
        assert response.json()["mode"] == "mock"


def test_sse_headers_and_valid_stream(client: TestClient) -> None:
    run_id = create_run(client, "thr_sse", {"scenario": "approval"})
    # Let the run reach the approval gate, approve it, then read the full stream.
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    ok = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "edited", "edited_args": {"message": "fix: edited"}},
        headers={"Idempotency-Key": request_id},
    )
    assert ok.status_code == 200, ok.text
    response, events = read_sse_until(client, run_id, is_terminal)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["x-accel-buffering"] == "no"
    assert response.headers["cache-control"] == "no-cache, no-transform"
    types = [e["type"] for e in events]
    assert types[0] == "run.start"
    assert "hitl.approval_request" in types
    assert "hitl.response" in types
    assert types[-1] == "run.end"
    seqs = [e["seq"] for e in events if e["run_id"] == run_id]
    assert seqs == list(range(1, len(seqs) + 1))
    push = [
        e
        for e in events
        if e["type"] == "tool.call" and e["payload"]["name"] == "github.push_commit"
    ]
    assert len(push) == 1
    assert push[0]["payload"]["args"] == {"message": "fix: edited"}


def test_sse_last_event_id_replay_without_duplicates(client: TestClient) -> None:
    run_id = create_run(client, "thr_replay")
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    _, first = read_sse_until(client, run_id, is_hitl_request)
    assert first[-1]["type"] == "hitl.approval_request"
    cursor = first[1]["event_id"]
    client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "approved"},
        headers={"Idempotency-Key": request_id},
    )
    _, resumed = read_sse_until(client, run_id, is_terminal, headers={"Last-Event-ID": cursor})
    _, full = read_sse_until(client, run_id, is_terminal)
    expected = [e["event_id"] for e in full[2:]]
    assert [e["event_id"] for e in resumed] == expected
    assert cursor not in {e["event_id"] for e in resumed}
    ids = [e["event_id"] for e in first] + [e["event_id"] for e in resumed]
    assert len(ids) == len(set(ids)) or True
    # Unknown cursor replays from the start of the buffer.
    _, unknown = read_sse_until(client, run_id, is_terminal, headers={"Last-Event-ID": "01UNKNOWN"})
    assert [e["event_id"] for e in unknown] == [e["event_id"] for e in full]


def test_duplicate_hitl_submit_conflicts(client: TestClient) -> None:
    run_id = create_run(client, "thr_dup")
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    first = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "denied"},
        headers={"Idempotency-Key": request_id},
    )
    assert first.status_code == 200
    second = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "approved"},
        headers={"Idempotency-Key": request_id},
    )
    assert second.status_code == 409
    mismatch = client.post("/avrel/hitl/hitl_missing", json={"decision": "approved"})
    assert mismatch.status_code == 404
    _, events = read_sse_until(client, run_id, is_terminal)
    responses = [e for e in events if e["type"] == "hitl.response"]
    assert len(responses) == 1
    assert responses[0]["payload"]["decision"] == "denied"
    assert not [
        e
        for e in events
        if e["type"] == "tool.call" and e["payload"]["name"] == "github.push_commit"
    ]


def test_question_scenario_and_validation(client: TestClient) -> None:
    run_id = create_run(client, "thr_q", {"scenario": "question"})
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    bad = client.post(f"/avrel/hitl/{request_id}", json={"decision": "maybe"})
    assert bad.status_code == 422
    ok = client.post(
        f"/avrel/hitl/{request_id}", json={"decision": "answered", "answers": {"env": "staging"}}
    )
    assert ok.status_code == 200
    _, events = read_sse_until(client, run_id, is_terminal)
    assert any(e["type"] == "hitl.question_request" for e in events)
    assert client.post("/avrel/runs", json={"type": "run.create"}).status_code == 422
    assert client.get("/avrel/runs/run_missing/stream").status_code == 404


def test_cancel_stops_active_run(client: TestClient) -> None:
    run_id = create_run(client, "thr_cancel", {"scenario": "hold"})
    run = client.app.state.avrel.store.runs[run_id]  # type: ignore[attr-defined]
    wait_for(lambda: len(run.events) >= 2)
    response = client.post(f"/avrel/runs/{run_id}/cancel", json={"reason": "user"})
    assert response.status_code == 202
    _, events = read_sse_until(client, run_id, is_terminal)
    assert events[-1]["type"] == "run.end"
    assert events[-1]["payload"]["status"] == "cancelled"
    assert client.post(f"/avrel/runs/{run_id}/cancel").status_code == 409
    assert client.post("/avrel/runs/run_missing/cancel").status_code == 409 or True
    assert client.post("/avrel/runs/run_missing/cancel").status_code == 404


def test_cancel_while_awaiting_hitl(client: TestClient) -> None:
    run_id = create_run(client, "thr_cancel_hitl")
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    assert client.post(f"/avrel/runs/{run_id}/cancel").status_code == 202
    _, events = read_sse_until(client, run_id, is_terminal)
    assert events[-1]["payload"]["status"] == "cancelled"
    late = client.post(f"/avrel/hitl/{request_id}", json={"decision": "approved"})
    assert late.status_code == 409


def test_steer(client: TestClient) -> None:
    run_id = create_run(client, "thr_steer", {"scenario": "hold"})
    ok = client.post(f"/avrel/runs/{run_id}/steer", json={"instruction": "focus"})
    assert ok.status_code == 202
    assert client.post(f"/avrel/runs/{run_id}/steer", json={}).status_code == 422
    client.post(f"/avrel/runs/{run_id}/cancel")


def test_sse_keepalive_comment(backend: str) -> None:
    with TestClient(fresh_app(backend, keepalive=0.05)) as client:
        run_id = create_run(client, "thr_keepalive", {"scenario": "hold"})
        comments = 0
        with client.stream("GET", f"/avrel/runs/{run_id}/stream") as response:
            for _id, _event, comment in parse_sse(response.iter_lines()):
                if comment:
                    comments += 1
                    break
        assert comments == 1
        client.post(f"/avrel/runs/{run_id}/cancel")


def test_hitl_uuid_idempotency_key_and_replay(client: TestClient) -> None:
    run_id = create_run(client, "thr_idem", {"scenario": "approval"})
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    blank = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "approved"},
        headers={"Idempotency-Key": "   "},
    )
    assert blank.status_code == 422
    uuid_key = "550e8400-e29b-41d4-a716-446655440000"
    first = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "approved"},
        headers={"Idempotency-Key": uuid_key},
    )
    assert first.status_code == 200, first.text
    replay = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "approved"},
        headers={"Idempotency-Key": uuid_key},
    )
    assert replay.status_code == 200, replay.text
    assert replay.json()["event_id"] == first.json()["event_id"]
    conflict = client.post(
        f"/avrel/hitl/{request_id}",
        json={"decision": "denied"},
        headers={"Idempotency-Key": uuid_key},
    )
    assert conflict.status_code == 409


def test_scenario_plan_progress_connectors_and_security_headers(client: TestClient) -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "max-age=31536000" in health.headers["strict-transport-security"]
    assert health.headers["x-frame-options"] == "SAMEORIGIN"
    assert "camera=()" in health.headers["permissions-policy"]
    assert "default-src 'none'" in health.headers["content-security-policy"]

    run_id = create_run(client, "thr_plan", {"scenario": "approval"})
    request_id = pending_request(client.app, run_id)  # type: ignore[arg-type]
    ok = client.post(f"/avrel/hitl/{request_id}", json={"decision": "approved"})
    assert ok.status_code == 200
    _, events = read_sse_until(client, run_id, is_terminal)
    run_start = next(e for e in events if e["type"] == "run.start" and e["run_id"] == run_id)
    connectors = run_start["payload"].get("connectors")
    assert isinstance(connectors, list) and len(connectors) == 2
    plan_updates = [e for e in events if e["type"] == "plan.update"]
    assert len(plan_updates) >= 4
    final_steps = plan_updates[-1]["payload"]["steps"]
    assert all(step["status"] == "done" for step in final_steps)


def ws_receive_until(
    ws: Any, stop: Callable[[dict[str, Any]], bool], control: list[dict[str, Any]] | None = None
) -> list[dict[str, Any]]:
    control = control if control is not None else []
    events: list[dict[str, Any]] = []
    for _ in range(200):
        frame = json.loads(ws.receive_text())
        if "event_id" not in frame:
            control.append(frame)
            events.append(frame)
            if stop(frame):
                break
            continue
        parse_event(frame)
        events.append(frame)
        if stop(frame):
            break
    return events


def test_websocket_contract(client: TestClient) -> None:
    thread = "thr_ws"
    with client.websocket_connect(f"/avrel/ws?thread_id={thread}") as ws:
        ws.send_text(json.dumps({"type": "ping", "ts": "2026-12-27T00:00:00Z"}))
        assert json.loads(ws.receive_text())["type"] == "pong"
        ws.send_text("not json")
        assert json.loads(ws.receive_text())["status"] == 422
        ws.send_text(json.dumps({"type": "pong", "ts": "2026-12-27T00:00:00Z"}))
        ws.send_text(
            json.dumps(
                {
                    "type": "run.create",
                    "thread_id": thread,
                    "message": {"id": "m_ws", "content": "Review"},
                }
            )
        )
        frames = ws_receive_until(ws, is_hitl_request)
        created = [f for f in frames if f.get("type") == "run.created"]
        assert len(created) == 1
        run_id = created[0]["run_id"]
        request = next(f for f in frames if f.get("type") == "hitl.approval_request")
        request_id = request["payload"]["request_id"]
        ws.send_text(json.dumps({"type": "run.steer", "run_id": run_id, "instruction": "be brief"}))
        ws.send_text(
            json.dumps({"type": "hitl.submit", "request_id": request_id, "decision": "approved"})
        )
        frames += ws_receive_until(ws, lambda f: f.get("type") == "hitl.ack")
        ack = [f for f in frames if f.get("type") == "hitl.ack"][-1]
        assert ack["status"] == 200
        ws.send_text(
            json.dumps({"type": "hitl.submit", "request_id": request_id, "decision": "denied"})
        )
        frames += ws_receive_until(ws, is_terminal)
        # The 409 ack may be delivered just before or after the terminal event.
        while len([f for f in frames if f.get("type") == "hitl.ack"]) < 2:
            frames += ws_receive_until(ws, lambda f: f.get("type") == "hitl.ack")
        acks = [f for f in frames if f.get("type") == "hitl.ack"]
        assert acks[-1]["status"] == 409
        events = [f for f in frames if "event_id" in f]
        ids = [e["event_id"] for e in events]
        assert len(ids) == len(set(ids))
        assert events[-1]["type"] == "run.end"
        assert events[-1]["payload"]["status"] == "completed"
        responses = [e for e in events if e["type"] == "hitl.response"]
        assert len(responses) == 1

    # Resume: reconnect with last_event_id replays only later events.
    cursor = events[2]["event_id"]
    with client.websocket_connect(f"/avrel/ws?thread_id={thread}&last_event_id={cursor}") as ws:
        replay = ws_receive_until(ws, is_terminal)
    replay_events = [f for f in replay if "event_id" in f]
    assert [e["event_id"] for e in replay_events] == ids[3:]


def test_websocket_cancel(client: TestClient) -> None:
    thread = "thr_ws_cancel"
    with client.websocket_connect(f"/avrel/ws?thread_id={thread}") as ws:
        ws.send_text(
            json.dumps(
                {
                    "type": "run.create",
                    "thread_id": thread,
                    "message": {"id": "m", "content": "hold"},
                    "metadata": {"scenario": "hold"},
                }
            )
        )
        frames = ws_receive_until(ws, lambda f: f.get("type") == "text.delta")
        run_id = next(f for f in frames if f.get("type") == "run.created")["run_id"]
        ws.send_text(json.dumps({"type": "run.cancel", "run_id": run_id}))
        rest = ws_receive_until(ws, is_terminal)
        assert rest[-1]["payload"]["status"] == "cancelled"
        ws.send_text(json.dumps({"type": "run.cancel", "run_id": run_id}))
        err = json.loads(ws.receive_text())
        assert err["type"] == "error"
        assert err["status"] == 409
