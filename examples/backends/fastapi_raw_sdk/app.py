"""fastapi-raw-sdk: zero-framework OpenAI Responses / Anthropic Messages adapter (AVR-016).

Mock mode (default) synthesises provider-native stream events. Live mode (`AVREL_MODE=live`)
is an optional hook that lazily imports the provider SDK if installed; the SDKs are never
required for CI.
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


class RawSdkAdapter(BaseAdapter):
    name = "raw-sdk"

    def __init__(self) -> None:
        self.provider = os.environ.get("AVREL_PROVIDER", "openai")
        if os.environ.get("AVREL_MODE") == "live":
            self.live_runner = self._live

    def to_native(self, step: Step) -> Iterable[NativeChunk]:
        d = step.data
        if self.provider == "anthropic":
            mapping = {
                "reasoning": NativeChunk("anthropic.thinking_delta", d),
                "text": NativeChunk("anthropic.text_delta", d),
                "tool_start": NativeChunk("anthropic.content_block_start.tool_use", d),
                "tool_args_delta": NativeChunk("anthropic.input_json_delta", d),
                "tool_result": NativeChunk("anthropic.tool_result", d),
            }
        else:
            mapping = {
                "reasoning": NativeChunk("response.reasoning_summary_text.delta", d),
                "text": NativeChunk("response.output_text.delta", d),
                "tool_start": NativeChunk("response.output_item.added.function_call", d),
                "tool_args_delta": NativeChunk("response.function_call_arguments.delta", d),
                "tool_result": NativeChunk("function_call_output", d),
            }
        if step.kind == "tool_args_delta":
            yield mapping["tool_args_delta"]
            return
        yield mapping.get(step.kind, NativeChunk(f"runtime.{step.kind}", d))

    def normalize(self, chunk: NativeChunk) -> list[dict[str, Any]]:
        kind = (
            chunk.kind.split(".", 1)[1]
            if chunk.kind.startswith(("anthropic.", "response.", "runtime."))
            else chunk.kind
        )
        table = {
            "thinking_delta": "reasoning",
            "reasoning_summary_text.delta": "reasoning",
            "text_delta": "text",
            "output_text.delta": "text",
            "content_block_start.tool_use": "tool_start",
            "output_item.added.function_call": "tool_start",
            "input_json_delta": "tool_args_delta",
            "function_call_arguments.delta": "tool_args_delta",
            "tool_result": "tool_result",
            "function_call_output": "tool_result",
        }
        if chunk.kind == "function_call_output":
            kind = "function_call_output"
        step_kind = table.get(kind, kind)
        data = dict(chunk.data)
        out = [{"kind": step_kind, "data": data}]
        if step_kind == "tool_args_delta":
            buffered = self.__dict__.setdefault("_args", {})
            key = data["call"]
            buffered[key] = buffered.get(key, "") + data["delta"]
            try:
                parsed = json.loads(buffered[key])
            except ValueError:
                return out
            buffered[key] = ""
            out.append({"kind": "tool_args_done", "data": {"call": key, "args": parsed}})
        return out

    async def _live(self, ctx: Any) -> None:
        try:
            if self.provider == "anthropic":
                import anthropic  # type: ignore[import-not-found]  # noqa: F401
            else:
                import openai  # type: ignore[import-not-found]  # noqa: F401
        except ImportError:
            await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
            await ctx.emit(
                "run.error",
                {
                    "code": "live_sdk_missing",
                    "message": f"Live mode requires the {self.provider} SDK to be installed.",
                    "recoverable": False,
                },
            )
            return
        # Live streaming would normalise provider events through `normalize`; mock mode is the
        # deterministic default for the reference deployment.
        await ctx.emit("run.start", {"input_message_id": ctx.run.message_id})
        await ctx.emit(
            "run.error",
            {
                "code": "live_not_configured",
                "message": "Live provider calls are not configured.",
                "recoverable": True,
            },
        )


app = create_app(RawSdkAdapter())
