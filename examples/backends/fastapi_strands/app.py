"""fastapi-strands: AWS Strands Agents adapter (AVR-016).

Mock mode emits Strands-shaped `stream_async()` events. Guarded tools await
`AvrelRunStore.wait_for_hitl` via the shared approval step. Agent-as-tool calls map to
`subagent.status`.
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


class StrandsAdapter(BaseAdapter):
    name = "strands"

    def __init__(self) -> None:
        if os.environ.get("AVREL_MODE") == "live":
            self.live_runner = self._live

    def to_native(self, step: Step) -> Iterable[NativeChunk]:
        d = step.data
        kinds = {
            "reasoning": "strands.reasoningText",
            "text": "strands.data",
            "tool_start": "strands.current_tool_use.start",
            "tool_args_delta": "strands.current_tool_use.delta",
            "tool_result": "strands.tool_result",
            "subagent": "strands.agent_as_tool",
            "approval": "strands.approval_wrapper",
        }
        yield NativeChunk(kinds.get(step.kind, f"strands.{step.kind}"), d)

    def normalize(self, chunk: NativeChunk) -> list[dict[str, Any]]:
        table = {
            "strands.reasoningText": "reasoning",
            "strands.data": "text",
            "strands.current_tool_use.start": "tool_start",
            "strands.current_tool_use.delta": "tool_args_delta",
            "strands.tool_result": "tool_result",
            "strands.agent_as_tool": "subagent",
            "strands.approval_wrapper": "approval",
        }
        kind = table.get(chunk.kind, chunk.kind.removeprefix("strands."))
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
            import strands  # type: ignore[import-not-found]  # noqa: F401
        except ImportError:
            await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
            await ctx.emit(
                "run.error",
                {
                    "code": "live_sdk_missing",
                    "message": "Live mode requires the strands package to be installed.",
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


app = create_app(StrandsAdapter())
