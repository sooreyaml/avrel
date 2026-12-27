"""Valid and malformed payload coverage for all 15 events and 6 actions."""

from __future__ import annotations

import json
from typing import Any

import pytest
from pydantic import ValidationError

from avrel_protocol import (
    AVREL_ACTION_TYPES,
    AVREL_EVENT_TYPES,
    AvrelEventEnvelope,
    is_avrel_event,
    parse_action,
    parse_event,
    parse_event_json,
)

ULID_A = "01JGZ0Q4Y8V3K2M5N6P7Q8R9SA"
UUID_V7 = "0190a5d2-7c3e-7b3a-9c1d-2f3e4a5b6c7d"
TS = "2026-12-27T01:00:00.000Z"

VALID_PAYLOADS: dict[str, dict[str, Any]] = {
    "run.start": {
        "input_message_id": "msg_user_1",
        "model": "reference",
        "connectors": [{"id": "github", "name": "GitHub", "status": "connected", "latency_ms": 12}],
        "metadata": {"scenario": "test"},
    },
    "run.end": {
        "status": "completed",
        "usage": {"input_tokens": 10, "output_tokens": 20, "latency_ms": 300},
    },
    "run.error": {
        "code": "upstream_timeout",
        "message": "Timed out",
        "recoverable": True,
        "details": {"attempt": 2},
    },
    "text.delta": {"message_id": "msg_a", "delta": "Hello", "index": 0},
    "reasoning.delta": {
        "block_id": "rsn_1",
        "delta": "Thinking",
        "status": "thinking",
        "duration_ms": 5,
    },
    "tool.call": {
        "call_id": "call_1",
        "name": "search",
        "args": {"q": "avrel"},
        "status": "running",
        "started_at": TS,
    },
    "tool.result": {
        "call_id": "call_1",
        "output": {"hits": 3},
        "is_error": False,
        "duration_ms": 42,
    },
    "plan.update": {
        "plan_id": "plan_1",
        "steps": [
            {"id": "s1", "title": "One", "status": "done"},
            {"id": "s2", "title": "Two", "status": "active", "detail": "working"},
        ],
    },
    "subagent.status": {
        "subagent_id": "sub_1",
        "name": "Researcher",
        "status": "running",
        "child_run_id": "run_child",
        "summary": "Searching",
    },
    "hitl.approval_request": {
        "request_id": "hitl_1",
        "call_id": "call_2",
        "tool_name": "github.push",
        "title": "Push?",
        "description": "Push commit",
        "args": {"branch": "main"},
        "editable_fields": ["branch"],
        "draft": {"kind": "code_diff", "content": "--- a\n+++ b\n"},
        "expires_at": TS,
    },
    "hitl.question_request": {
        "request_id": "hitl_2",
        "kind": "form",
        "title": "Details",
        "description": "Fill in",
        "questions": [
            {
                "id": "q1",
                "prompt": "Pick",
                "kind": "single",
                "options": [{"id": "a", "label": "A"}],
                "allow_other": True,
                "required": True,
            }
        ],
        "schema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "minLength": 1},
                "tags": {"type": "array", "items": {"type": "string", "enum": ["x"]}},
                "email": {"type": "string", "format": "email", "default": None},
            },
            "required": ["name"],
        },
        "expires_at": TS,
    },
    "hitl.response": {
        "request_id": "hitl_1",
        "decision": "edited",
        "edited_args": {"branch": "dev"},
        "answers": {"q1": "a"},
        "actor": "user",
    },
    "artifact.open": {
        "artifact_id": "art_1",
        "kind": "diff",
        "title": "Patch",
        "language": "diff",
        "content": "",
        "filename": "a.diff",
    },
    "artifact.delta": {"artifact_id": "art_1", "delta": "+line\n", "patch_mode": "append"},
    "citation.add": {
        "citation_id": "cit_1",
        "message_id": "msg_a",
        "index": 1,
        "source_url": "https://example.com",
        "title": "Example",
        "snippet": "Snippet",
        "span": {"start": 0, "end": 4},
    },
}

MALFORMED_PAYLOADS: dict[str, list[dict[str, Any]]] = {
    "run.start": [
        {},
        {"input_message_id": ""},
        {"input_message_id": 3},
        {"input_message_id": "m", "connectors": [{"id": "c", "status": "broken"}]},
        {"input_message_id": "m", "metadata": []},
    ],
    "run.end": [
        {},
        {"status": "failed"},
        {"status": "completed", "usage": {"input_tokens": -1}},
        {"status": "completed", "usage": {"input_tokens": 1.5}},
    ],
    "run.error": [
        {"code": "x", "message": "m"},
        {"code": "x", "message": "m", "recoverable": "yes"},
        {"code": "", "message": "m", "recoverable": True},
    ],
    "text.delta": [
        {"message_id": "m"},
        {"delta": "x"},
        {"message_id": "m", "delta": 1},
        {"message_id": "m", "delta": "x", "index": -1},
    ],
    "reasoning.delta": [
        {"block_id": "b"},
        {"block_id": "b", "delta": "d", "status": "paused"},
        {"block_id": "b", "delta": "d", "duration_ms": -1},
    ],
    "tool.call": [
        {"call_id": "c", "name": "n", "args": {}, "status": "done"},
        {"call_id": "c", "name": "n", "args": ["a"], "status": "running"},
        {"call_id": "c", "name": "n", "args": 4, "status": "running"},
        {"call_id": "c", "name": "n", "args": {}, "status": "running", "started_at": "yesterday"},
    ],
    "tool.result": [
        {"call_id": "c", "is_error": False},
        {"call_id": "c", "output": 1},
        {"call_id": "c", "output": 1, "is_error": 0},
    ],
    "plan.update": [
        {"plan_id": "p"},
        {"plan_id": "p", "steps": [{"id": "s", "title": "t", "status": "blocked"}]},
        {"plan_id": "p", "steps": {}},
    ],
    "subagent.status": [
        {"subagent_id": "s", "name": "n", "status": "running"},
        {"subagent_id": "s", "name": "n", "status": "queued", "child_run_id": "r"},
    ],
    "hitl.approval_request": [
        {"request_id": "r", "tool_name": "t"},
        {"request_id": "r", "tool_name": "t", "args": "not-an-object"},
        {"request_id": "r", "tool_name": "t", "args": {}, "draft": {"kind": "pdf", "content": ""}},
        {"request_id": "r", "tool_name": "t", "args": {}, "editable_fields": "branch"},
    ],
    "hitl.question_request": [
        {"request_id": "r", "kind": "form"},
        {"request_id": "r", "kind": "dropdown", "title": "t"},
        {
            "request_id": "r",
            "kind": "form",
            "title": "t",
            "schema": {"properties": {"a": {"type": "object"}}},
        },
        {"request_id": "r", "kind": "single", "title": "t", "questions": [{"id": "q"}]},
    ],
    "hitl.response": [
        {"request_id": "r"},
        {"request_id": "r", "decision": "skipped"},
        {"request_id": "r", "decision": "edited", "edited_args": []},
    ],
    "artifact.open": [
        {"artifact_id": "a", "kind": "code"},
        {"artifact_id": "a", "kind": "pdf", "title": "t"},
    ],
    "artifact.delta": [
        {"artifact_id": "a"},
        {"artifact_id": "a", "delta": "d", "patch_mode": "prepend"},
    ],
    "citation.add": [
        {"citation_id": "c", "message_id": "m", "source_url": "u", "title": "t", "snippet": "s"},
        {
            "citation_id": "c",
            "message_id": "m",
            "index": -1,
            "source_url": "u",
            "title": "t",
            "snippet": "s",
        },
        {
            "citation_id": "c",
            "message_id": "m",
            "index": 1,
            "source_url": "u",
            "title": "t",
            "snippet": "s",
            "span": {"start": 0},
        },
    ],
}


def envelope(type_: str, payload: Any, **overrides: Any) -> dict[str, Any]:
    event: dict[str, Any] = {
        "v": 1,
        "event_id": ULID_A,
        "seq": 1,
        "ts": TS,
        "thread_id": "thr_1",
        "run_id": "run_1",
        "type": type_,
        "payload": payload,
    }
    event.update(overrides)
    return event


def test_taxonomy_has_15_events_and_6_actions() -> None:
    assert len(AVREL_EVENT_TYPES) == 15
    assert len(set(AVREL_EVENT_TYPES)) == 15
    assert set(VALID_PAYLOADS) == set(AVREL_EVENT_TYPES)
    assert set(MALFORMED_PAYLOADS) == set(AVREL_EVENT_TYPES)
    assert len(AVREL_ACTION_TYPES) == 6


@pytest.mark.parametrize("type_", AVREL_EVENT_TYPES)
def test_valid_event(type_: str) -> None:
    event = envelope(type_, VALID_PAYLOADS[type_])
    parsed = parse_event(event)
    assert parsed.type == type_
    assert parsed.model_dump(mode="json", by_alias=True, exclude_unset=True) == event
    assert is_avrel_event(event)
    assert parse_event_json(json.dumps(event)).type == type_


@pytest.mark.parametrize("type_", AVREL_EVENT_TYPES)
def test_valid_event_with_parent_and_uuidv7(type_: str) -> None:
    event = envelope(type_, VALID_PAYLOADS[type_], parent_run_id="run_parent", event_id=UUID_V7)
    assert parse_event(event).parent_run_id == "run_parent"


@pytest.mark.parametrize("type_", AVREL_EVENT_TYPES)
def test_malformed_payloads_rejected(type_: str) -> None:
    for payload in MALFORMED_PAYLOADS[type_]:
        with pytest.raises(ValidationError):
            parse_event(envelope(type_, payload))


@pytest.mark.parametrize("type_", AVREL_EVENT_TYPES)
def test_missing_payload_and_unknown_payload_key_rejected(type_: str) -> None:
    event = envelope(type_, VALID_PAYLOADS[type_])
    del event["payload"]
    with pytest.raises(ValidationError):
        parse_event(event)
    extra = envelope(type_, {**VALID_PAYLOADS[type_], "unexpected_key": True})
    with pytest.raises(ValidationError):
        parse_event(extra)


VALID_TEXT = envelope("text.delta", VALID_PAYLOADS["text.delta"])

BAD_ENVELOPES: list[dict[str, Any]] = [
    {"v": 2},
    {"v": True},
    {"v": "1"},
    {"event_id": "0190a5d2-7c3e-4b3a-9c1d-2f3e4a5b6c7d"},
    {"event_id": "01JGZ0Q4Y8V3K2M5N6P7Q8R9S"},
    {"event_id": "01JGZ0Q4Y8V3K2M5N6P7Q8R9SU"},
    {"seq": -1},
    {"seq": 1.5},
    {"seq": "1"},
    {"seq": True},
    {"ts": "2026-12-27 01:00:00"},
    {"ts": "2026-12-27T01:00:00"},
    {"ts": "2026-02-30T01:00:00Z"},
    {"thread_id": ""},
    {"run_id": ""},
    {"parent_run_id": None},
    {"type": "run.paused"},
    {"trace_id": "x"},
]


@pytest.mark.parametrize("override", BAD_ENVELOPES)
def test_bad_envelope_rejected(override: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        parse_event({**VALID_TEXT, **override})


@pytest.mark.parametrize(
    "override",
    [
        {"seq": 0},
        {"ts": "2026-12-27T02:00:00+01:00"},
        {"ts": "2026-12-27T01:00:00Z"},
        {"event_id": ULID_A.lower()},
    ],
)
def test_envelope_variants_accepted(override: dict[str, Any]) -> None:
    parse_event({**VALID_TEXT, **override})


@pytest.mark.parametrize("key", ["v", "event_id", "seq", "ts", "thread_id", "run_id", "type"])
def test_missing_envelope_key_rejected(key: str) -> None:
    event = dict(VALID_TEXT)
    del event[key]
    with pytest.raises(ValidationError):
        parse_event(event)


@pytest.mark.parametrize("value", [None, 1, "event", [], True])
def test_non_object_rejected(value: Any) -> None:
    assert not is_avrel_event(value)


def test_untyped_envelope_accepts_unknown_type_but_rejects_bad_framing() -> None:
    AvrelEventEnvelope.model_validate({**VALID_TEXT, "type": "future.event"})
    with pytest.raises(ValidationError):
        AvrelEventEnvelope.model_validate({**VALID_TEXT, "seq": -1})


VALID_ACTIONS: dict[str, dict[str, Any]] = {
    "run.create": {
        "type": "run.create",
        "thread_id": "thr_1",
        "message": {
            "id": "msg_1",
            "content": "Review PR 482",
            "attachments": [
                {"id": "att_1", "name": "diff.patch", "mime_type": "text/x-diff", "size_bytes": 120}
            ],
        },
        "metadata": {"source": "composer"},
    },
    "hitl.submit": {
        "type": "hitl.submit",
        "request_id": "hitl_1",
        "decision": "edited",
        "edited_args": {"branch": "dev"},
        "comment": "Use dev",
    },
    "run.cancel": {"type": "run.cancel", "run_id": "run_1", "reason": "user stopped"},
    "run.steer": {"type": "run.steer", "run_id": "run_1", "instruction": "Focus on tests"},
    "ping": {"type": "ping", "ts": TS},
    "pong": {"type": "pong", "ts": TS},
}

MALFORMED_ACTIONS: dict[str, list[dict[str, Any]]] = {
    "run.create": [
        {"type": "run.create", "thread_id": "thr_1"},
        {"type": "run.create", "thread_id": "", "message": {"id": "m", "content": "c"}},
        {"type": "run.create", "thread_id": "t", "message": {"id": "m"}},
        {
            "type": "run.create",
            "thread_id": "t",
            "message": {"id": "m", "content": "c", "attachments": [{}]},
        },
        {
            "type": "run.create",
            "thread_id": "t",
            "message": {"id": "m", "content": "c"},
            "extra": 1,
        },
    ],
    "hitl.submit": [
        {"type": "hitl.submit", "request_id": "r"},
        {"type": "hitl.submit", "request_id": "r", "decision": "expired"},
        {"type": "hitl.submit", "request_id": "r", "decision": "approved", "edited_args": "x"},
        {"type": "hitl.submit", "request_id": "", "decision": "approved"},
    ],
    "run.cancel": [{"type": "run.cancel"}, {"type": "run.cancel", "run_id": 1}],
    "run.steer": [
        {"type": "run.steer", "run_id": "r"},
        {"type": "run.steer", "run_id": "r", "instruction": ""},
    ],
    "ping": [{"type": "ping"}, {"type": "ping", "ts": "now"}],
    "pong": [{"type": "pong"}, {"type": "pong", "ts": 123}],
}


@pytest.mark.parametrize("type_", AVREL_ACTION_TYPES)
def test_valid_action(type_: str) -> None:
    action = VALID_ACTIONS[type_]
    parsed = parse_action(action)
    assert parsed.type == type_
    assert parsed.model_dump(mode="json", exclude_unset=True) == action


@pytest.mark.parametrize("type_", AVREL_ACTION_TYPES)
def test_malformed_action_rejected(type_: str) -> None:
    for action in MALFORMED_ACTIONS[type_]:
        with pytest.raises(ValidationError):
            parse_action(action)


@pytest.mark.parametrize(
    "value",
    [{"type": "run.pause", "run_id": "r"}, {"run_id": "r"}, {"type": "run.start"}, None, "ping"],
)
def test_unknown_action_rejected(value: Any) -> None:
    with pytest.raises(ValidationError):
        parse_action(value)
