"""Client-to-server Avrel actions (FR-PRO-03)."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, TypeAdapter

from avrel_protocol.envelope import Id, IsoTimestamp, JsonObject, NonNegInt, StrictModel


class AttachmentRef(StrictModel):
    """Reference to an uploaded attachment on a user message."""

    id: Id
    name: str | None = None
    mime_type: str | None = None
    url: str | None = None
    size_bytes: NonNegInt | None = None


class UserMessage(StrictModel):
    id: Id
    content: str
    attachments: list[AttachmentRef] | None = None


class RunCreateAction(StrictModel):
    """`run.create`: start a run (POST /avrel/runs or WS frame)."""

    type: Literal["run.create"]
    thread_id: Id
    message: UserMessage
    metadata: JsonObject | None = None


class HitlSubmitAction(StrictModel):
    """`hitl.submit`: answer an approval or question gate."""

    type: Literal["hitl.submit"]
    request_id: Id
    decision: Literal["approved", "denied", "edited", "answered"]
    edited_args: JsonObject | None = None
    answers: JsonObject | None = None
    comment: str | None = None


class RunCancelAction(StrictModel):
    """`run.cancel`: stop a running turn."""

    type: Literal["run.cancel"]
    run_id: Id
    reason: str | None = None


class RunSteerAction(StrictModel):
    """`run.steer`: inject a mid-run instruction (WS-first)."""

    type: Literal["run.steer"]
    run_id: Id
    instruction: Id


class PingAction(StrictModel):
    type: Literal["ping"]
    ts: IsoTimestamp


class PongAction(StrictModel):
    type: Literal["pong"]
    ts: IsoTimestamp


AVREL_ACTION_TYPES: tuple[str, ...] = (
    "run.create",
    "hitl.submit",
    "run.cancel",
    "run.steer",
    "ping",
    "pong",
)

AvrelActionType = Literal["run.create", "hitl.submit", "run.cancel", "run.steer", "ping", "pong"]

#: Discriminated union over all 6 client-to-server actions.
AvrelAction = Annotated[
    RunCreateAction | HitlSubmitAction | RunCancelAction | RunSteerAction | PingAction | PongAction,
    Field(discriminator="type"),
]

AvrelActionAdapter: TypeAdapter[AvrelAction] = TypeAdapter(AvrelAction)


def parse_action(data: object) -> AvrelAction:
    """Validate a Python object (e.g. decoded JSON) as a client-to-server action."""
    return AvrelActionAdapter.validate_python(data)


def parse_action_json(data: str | bytes) -> AvrelAction:
    """Validate JSON text as a client-to-server action."""
    return AvrelActionAdapter.validate_json(data)
