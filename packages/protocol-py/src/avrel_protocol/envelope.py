"""Canonical Avrel event envelope (FR-PRO-01)."""

from __future__ import annotations

import re
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic_core import PydanticCustomError

PROTOCOL_VERSION: Literal[1] = 1

#: Crockford base32 ULID (26 chars, first char 0-7).
ULID_REGEX = r"^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$"
#: RFC 9562 UUID version 7.
UUIDV7_REGEX = (
    r"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$"
)

_ISO_DATE = (
    r"(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29"
    r"|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)"
    r"|(?:02)-(?:0[1-9]|1\d|2[0-8])))"
)
_ISO_TIME = r"T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?"
#: ISO-8601 date-time in UTC (`Z`).
ISO_DATETIME_UTC_REGEX = "^" + _ISO_DATE + _ISO_TIME + r"(?:Z))$"
#: ISO-8601 date-time in UTC (`Z`) or with an explicit numeric offset.
ISO_DATETIME_OFFSET_REGEX = "^" + _ISO_DATE + _ISO_TIME + r"(?:Z|([+-](?:[01]\d|2[0-3]):[0-5]\d)))$"

_EVENT_ID_RE = (re.compile(ULID_REGEX), re.compile(UUIDV7_REGEX))
_TIMESTAMP_RE = (re.compile(ISO_DATETIME_UTC_REGEX), re.compile(ISO_DATETIME_OFFSET_REGEX))


def _check_event_id(value: str) -> str:
    if not any(p.search(value) for p in _EVENT_ID_RE):
        raise ValueError("event_id must be a ULID or UUIDv7")
    return value


def _check_timestamp(value: str) -> str:
    if not any(p.search(value) for p in _TIMESTAMP_RE):
        raise ValueError("timestamp must be an ISO-8601 date-time with a timezone")
    return value


#: `event_id`: ULID or UUIDv7. Maps to SSE `id:` and WS `last_event_id`.
EventId = Annotated[
    str,
    AfterValidator(_check_event_id),
    Field(
        json_schema_extra={
            "anyOf": [
                {"type": "string", "format": "ulid", "pattern": ULID_REGEX},
                {"type": "string", "format": "uuid", "pattern": UUIDV7_REGEX},
            ]
        }
    ),
]

#: ISO-8601 timestamp string (kept as `str` so wire values round-trip unchanged).
IsoTimestamp = Annotated[
    str,
    AfterValidator(_check_timestamp),
    Field(
        json_schema_extra={
            "anyOf": [
                {"type": "string", "format": "date-time", "pattern": ISO_DATETIME_UTC_REGEX},
                {"type": "string", "format": "date-time", "pattern": ISO_DATETIME_OFFSET_REGEX},
            ]
        }
    ),
]


def _check_version(value: Any) -> Any:
    # bool is an int subclass in Python; JSON `true` must not satisfy literal 1.
    if isinstance(value, bool):
        raise PydanticCustomError("literal_error", "Input should be 1")
    return value


#: Protocol major version: literal 1 (booleans rejected).
ProtocolVersion = Annotated[Literal[1], BeforeValidator(_check_version)]

#: Non-empty identifier string.
Id = Annotated[str, StringConstraints(min_length=1)]

#: Non-negative integer that is exactly representable as a JavaScript number.
NonNegInt = Annotated[int, Field(ge=0, le=9007199254740991)]

#: Non-negative finite number.
NonNegFloat = Annotated[float, Field(ge=0)]

JsonObject = dict[str, Any]


class StrictModel(BaseModel):
    """Base model rejecting unknown keys and explicit `null` for optional fields.

    Optional fields mirror Zod `z.optional()`: they may be omitted but, unlike a
    nullable field, may not be sent as `null`.
    """

    model_config = ConfigDict(extra="forbid", strict=True)

    @model_validator(mode="before")
    @classmethod
    def _reject_null_optional_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for name, field in cls.model_fields.items():
                key = field.alias or name
                extra = field.json_schema_extra
                nullable = isinstance(extra, dict) and extra.get("x-avrel-nullable") is True
                if key in data and data[key] is None and not field.is_required() and not nullable:
                    raise ValueError(f"{key} may be omitted but must not be null")
        return data


class AvrelEventEnvelope(StrictModel):
    """Envelope shared by every server-to-client event (payload left untyped)."""

    v: ProtocolVersion
    event_id: EventId
    seq: NonNegInt
    ts: IsoTimestamp
    thread_id: Id
    run_id: Id
    parent_run_id: Id | None = None
    type: Id
    payload: Any
