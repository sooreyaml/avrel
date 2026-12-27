"""fastapi-langgraph: LangGraph adapter (AVR-017).

Mock mode emits chunks shaped like `graph.astream(stream_mode=["messages", "updates"])`.
HITL maps `__interrupt__` to `hitl.approval_request` and resumes as `Command(resume=...)`.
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


class LangGraphAdapter(BaseAdapter):
    name = "langgraph"

    def __init__(self) -> None:
        if os.environ.get("AVREL_MODE") == "live":
            self.live_runner = self._live

    def to_native(self, step: Step) -> Iterable[NativeChunk]:
        d = step.data
        if step.kind == "approval":
            yield NativeChunk("updates.__interrupt__", d)
            return
        if step.kind == "question":
            yield NativeChunk("updates.__interrupt__", {**d, "question": True})
            return
        kinds = {
            "reasoning": "messages.reasoning",
            "text": "messages.ai_chunk",
            "tool_start": "messages.tool_call_chunk.start",
            "tool_args_delta": "messages.tool_call_chunk.args",
            "tool_result": "updates.tool_node",
            "plan": "updates.plan",
        }
        yield NativeChunk(kinds.get(step.kind, f"updates.{step.kind}"), d)

    def normalize(self, chunk: NativeChunk) -> list[dict[str, Any]]:
        table = {
            "messages.reasoning": "reasoning",
            "messages.ai_chunk": "text",
            "messages.tool_call_chunk.start": "tool_start",
            "messages.tool_call_chunk.args": "tool_args_delta",
            "updates.tool_node": "tool_result",
            "updates.plan": "plan",
            "updates.__interrupt__": "approval",
        }
        kind = table.get(chunk.kind, chunk.kind.split(".", 1)[-1])
        data = dict(chunk.data)
        if kind == "approval" and data.pop("question", False):
            kind = "question"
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
            import langgraph  # type: ignore[import-not-found]  # noqa: F401
        except ImportError:
            await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
            await ctx.emit(
                "run.error",
                {
                    "code": "live_sdk_missing",
                    "message": "Live mode requires the langgraph package to be installed.",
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


app = create_app(LangGraphAdapter())
