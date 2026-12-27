"""The 15 canonical Avrel server-to-client events (FR-PRO-02)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import Field, TypeAdapter

from avrel_protocol.envelope import (
    EventId,
    Id,
    IsoTimestamp,
    JsonObject,
    NonNegFloat,
    NonNegInt,
    ProtocolVersion,
    StrictModel,
)

# ---------------------------------------------------------------------------
# Shared payload value types
# ---------------------------------------------------------------------------


class ConnectorHealth(StrictModel):
    """Health of an MCP/tool connector reported on `run.start`."""

    id: Id
    name: str | None = None
    status: Literal["connected", "connecting", "degraded", "offline"]
    latency_ms: NonNegFloat | None = None
    message: str | None = None


class DraftPayload(StrictModel):
    """Agent-generated outgoing draft reviewed in DraftReviewCard (FR-UI-11)."""

    kind: Literal["email", "message", "code_diff"]
    content: str
    subject: str | None = None
    recipients: list[str] | None = None
    language: str | None = None
    filename: str | None = None


class QuestionOption(StrictModel):
    id: Id
    label: str
    description: str | None = None


class QuestionItem(StrictModel):
    """One question in a QuestionCard (single/multi select, stepped wizard)."""

    id: Id
    prompt: str
    kind: Literal["single", "multi", "text"] | None = None
    options: list[QuestionOption] | None = None
    allow_other: bool | None = None
    required: bool | None = None


class JsonSchemaFieldItems(StrictModel):
    type: Literal["string"]
    enum: list[str] | None = None


class JsonSchemaField(StrictModel):
    """One field of the InlineFormCard JSON Schema subset (FR-UI-12)."""

    type: Literal["string", "number", "integer", "boolean", "array"]
    title: str | None = None
    description: str | None = None
    enum: list[str] | None = None
    items: JsonSchemaFieldItems | None = None
    default: Any = Field(default_factory=lambda: None, json_schema_extra={"x-avrel-nullable": True})
    minLength: NonNegInt | None = None
    maxLength: NonNegInt | None = None
    minimum: float | None = None
    maximum: float | None = None
    pattern: str | None = None
    format: Literal["email", "uri", "date"] | None = None


class JsonSchemaSubset(StrictModel):
    """JSON Schema subset accepted by `hitl.question_request.schema` for `kind == "form"`."""

    type: Literal["object"] | None = None
    title: str | None = None
    description: str | None = None
    properties: dict[str, JsonSchemaField]
    required: list[str] | None = None


class PlanStep(StrictModel):
    id: Id
    title: str
    status: Literal["pending", "active", "done", "skipped", "failed"]
    detail: str | None = None


class RunUsage(StrictModel):
    input_tokens: NonNegInt | None = None
    output_tokens: NonNegInt | None = None
    latency_ms: NonNegFloat | None = None


class CitationSpan(StrictModel):
    start: NonNegInt
    end: NonNegInt


# ---------------------------------------------------------------------------
# Payloads
# ---------------------------------------------------------------------------


class RunStartPayload(StrictModel):
    input_message_id: Id
    model: str | None = None
    connectors: list[ConnectorHealth] | None = None
    metadata: JsonObject | None = None


class RunEndPayload(StrictModel):
    status: Literal["completed", "cancelled"]
    usage: RunUsage | None = None


class RunErrorPayload(StrictModel):
    code: Id
    message: str
    recoverable: bool
    details: JsonObject | None = None


class TextDeltaPayload(StrictModel):
    message_id: Id
    delta: str
    index: NonNegInt | None = None


class ReasoningDeltaPayload(StrictModel):
    block_id: Id
    delta: str
    status: Literal["thinking", "done"] | None = None
    duration_ms: NonNegFloat | None = None


class ToolCallPayload(StrictModel):
    call_id: Id
    name: Id
    #: Parsed arguments, or a (possibly partial / malformed) JSON string while streaming.
    args: JsonObject | str
    status: Literal["pending", "running"]
    started_at: IsoTimestamp | None = None


class ToolResultPayload(StrictModel):
    call_id: Id
    output: Any
    is_error: bool
    duration_ms: NonNegFloat | None = None


class PlanUpdatePayload(StrictModel):
    plan_id: Id
    steps: list[PlanStep]


class SubagentStatusPayload(StrictModel):
    subagent_id: Id
    name: Id
    status: Literal["spawned", "running", "completed", "failed"]
    child_run_id: Id
    summary: str | None = None


class HitlApprovalRequestPayload(StrictModel):
    request_id: Id
    call_id: Id | None = None
    tool_name: Id
    title: str | None = None
    description: str | None = None
    args: JsonObject
    editable_fields: list[str] | None = None
    draft: DraftPayload | None = None
    expires_at: IsoTimestamp | None = None


class HitlQuestionRequestPayload(StrictModel):
    request_id: Id
    kind: Literal["single", "multi", "stepped", "form"]
    title: Id
    description: str | None = None
    questions: list[QuestionItem] | None = None
    schema_: JsonSchemaSubset | None = Field(default=None, alias="schema")
    expires_at: IsoTimestamp | None = None


class HitlResponsePayload(StrictModel):
    request_id: Id
    decision: Literal["approved", "denied", "edited", "answered", "expired"]
    edited_args: JsonObject | None = None
    answers: JsonObject | None = None
    actor: str | None = None


class ArtifactOpenPayload(StrictModel):
    artifact_id: Id
    kind: Literal["code", "markdown", "html", "diff"]
    title: str
    language: str | None = None
    content: str | None = None
    filename: str | None = None


class ArtifactDeltaPayload(StrictModel):
    artifact_id: Id
    delta: str
    patch_mode: Literal["append", "replace"] | None = None


class CitationAddPayload(StrictModel):
    citation_id: Id
    message_id: Id
    index: NonNegInt
    source_url: str
    title: str
    snippet: str
    span: CitationSpan | None = None


# ---------------------------------------------------------------------------
# Events
# ---------------------------------------------------------------------------


class _EventBase(StrictModel):
    v: ProtocolVersion
    event_id: EventId
    seq: NonNegInt
    ts: IsoTimestamp
    thread_id: Id
    run_id: Id
    parent_run_id: Id | None = None


class RunStartEvent(_EventBase):
    type: Literal["run.start"]
    payload: RunStartPayload


class RunEndEvent(_EventBase):
    type: Literal["run.end"]
    payload: RunEndPayload


class RunErrorEvent(_EventBase):
    type: Literal["run.error"]
    payload: RunErrorPayload


class TextDeltaEvent(_EventBase):
    type: Literal["text.delta"]
    payload: TextDeltaPayload


class ReasoningDeltaEvent(_EventBase):
    type: Literal["reasoning.delta"]
    payload: ReasoningDeltaPayload


class ToolCallEvent(_EventBase):
    type: Literal["tool.call"]
    payload: ToolCallPayload


class ToolResultEvent(_EventBase):
    type: Literal["tool.result"]
    payload: ToolResultPayload


class PlanUpdateEvent(_EventBase):
    type: Literal["plan.update"]
    payload: PlanUpdatePayload


class SubagentStatusEvent(_EventBase):
    type: Literal["subagent.status"]
    payload: SubagentStatusPayload


class HitlApprovalRequestEvent(_EventBase):
    type: Literal["hitl.approval_request"]
    payload: HitlApprovalRequestPayload


class HitlQuestionRequestEvent(_EventBase):
    type: Literal["hitl.question_request"]
    payload: HitlQuestionRequestPayload


class HitlResponseEvent(_EventBase):
    type: Literal["hitl.response"]
    payload: HitlResponsePayload


class ArtifactOpenEvent(_EventBase):
    type: Literal["artifact.open"]
    payload: ArtifactOpenPayload


class ArtifactDeltaEvent(_EventBase):
    type: Literal["artifact.delta"]
    payload: ArtifactDeltaPayload


class CitationAddEvent(_EventBase):
    type: Literal["citation.add"]
    payload: CitationAddPayload


#: All 15 canonical event type discriminators, in spec order.
AVREL_EVENT_TYPES: tuple[str, ...] = (
    "run.start",
    "run.end",
    "run.error",
    "text.delta",
    "reasoning.delta",
    "tool.call",
    "tool.result",
    "plan.update",
    "subagent.status",
    "hitl.approval_request",
    "hitl.question_request",
    "hitl.response",
    "artifact.open",
    "artifact.delta",
    "citation.add",
)

AVREL_HITL_EVENT_TYPES: tuple[str, ...] = (
    "hitl.approval_request",
    "hitl.question_request",
    "hitl.response",
)

AvrelEventType = Literal[
    "run.start",
    "run.end",
    "run.error",
    "text.delta",
    "reasoning.delta",
    "tool.call",
    "tool.result",
    "plan.update",
    "subagent.status",
    "hitl.approval_request",
    "hitl.question_request",
    "hitl.response",
    "artifact.open",
    "artifact.delta",
    "citation.add",
]

#: Discriminated union over all 15 canonical server-to-client events.
AvrelEvent = Annotated[
    RunStartEvent
    | RunEndEvent
    | RunErrorEvent
    | TextDeltaEvent
    | ReasoningDeltaEvent
    | ToolCallEvent
    | ToolResultEvent
    | PlanUpdateEvent
    | SubagentStatusEvent
    | HitlApprovalRequestEvent
    | HitlQuestionRequestEvent
    | HitlResponseEvent
    | ArtifactOpenEvent
    | ArtifactDeltaEvent
    | CitationAddEvent,
    Field(discriminator="type"),
]

AvrelEventAdapter: TypeAdapter[AvrelEvent] = TypeAdapter(AvrelEvent)


def parse_event(data: object) -> AvrelEvent:
    """Validate a Python object (e.g. decoded JSON) as a canonical Avrel event."""
    return AvrelEventAdapter.validate_python(data)


def parse_event_json(data: str | bytes) -> AvrelEvent:
    """Validate JSON text (one JSONL line or WS frame) as a canonical Avrel event."""
    return AvrelEventAdapter.validate_json(data)


def is_avrel_event(data: object) -> bool:
    """Return True when `data` is a valid canonical Avrel event."""
    try:
        AvrelEventAdapter.validate_python(data)
    except ValueError:
        return False
    return True
