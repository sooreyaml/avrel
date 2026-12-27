"""fastapi-pydantic-ai: PydanticAI adapter (AVR-017).

Mock mode emits `agent.iter()` / `node.stream()` part deltas: `ThinkingPartDelta` ->
`reasoning.delta`, `ToolCallPartDelta` -> `tool.call`. Deferred approvals map
`ApprovalRequired` / `DeferredToolResults`.
"""

from __future__ import annotations

import json
import os
from collections.abc import Iterable
from typing import Any

from _shared.base import BaseAdapter
from _shared.router import create_app
from _shared.runtime import NativeChunk
from _shared.scenario import Step


class PydanticAIAdapter(BaseAdapter):
    name = "pydantic-ai"

    def __init__(self) -> None:
        if os.environ.get("AVREL_MODE") == "live":
            self.live_runner = self._live

    def to_native(self, step: Step) -> Iterable[NativeChunk]:
        d = step.data
        kinds = {
            "reasoning": "ThinkingPartDelta",
            "text": "TextPartDelta",
            "tool_start": "ToolCallPart",
            "tool_args_delta": "ToolCallPartDelta",
            "tool_result": "ToolReturnPart",
            "approval": "ApprovalRequired",
            "question": "CallDeferred",
        }
        yield NativeChunk(kinds.get(step.kind, f"node.{step.kind}"), d)

    def normalize(self, chunk: NativeChunk) -> list[dict[str, Any]]:
        table = {
            "ThinkingPartDelta": "reasoning",
            "TextPartDelta": "text",
            "ToolCallPart": "tool_start",
            "ToolCallPartDelta": "tool_args_delta",
            "ToolReturnPart": "tool_result",
            "ApprovalRequired": "approval",
            "CallDeferred": "question",
        }
        kind = table.get(chunk.kind, chunk.kind.removeprefix("node."))
        data = dict(chunk.data)
        out = [{"kind": kind, "data": data}]
        if kind == "tool_args_delta":
            buffered: dict[str, str] = self.__dict__.setdefault("_args", {})
            key = str(data["call"])
            buffered[key] = buffered.get(key, "") + str(data["delta"])
            try:
                parsed = json.loads(buffered[key])
            except ValueError:
                return out
            buffered[key] = ""
            out.append({"kind": "tool_args_done", "data": {"call": key, "args": parsed}})
        return out

    async def _live(self, ctx: Any) -> None:
        try:
            import pydantic_ai  # type: ignore[import-not-found]  # noqa: F401
        except ImportError:
            await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
            await ctx.emit(
                "run.error",
                {
                    "code": "live_sdk_missing",
                    "message": "Live mode requires the pydantic_ai package to be installed.",
                    "recoverable": False,
                },
            )
            return
        await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
        await ctx.emit(
            "run.error",
            {
                "code": "live_not_configured",
                "message": "Live runtime calls are not configured.",
                "recoverable": True,
            },
        )


app = create_app(PydanticAIAdapter())
