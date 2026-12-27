"""Base class for reference backend adapters."""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterable
from typing import Any

from _shared.runtime import NativeChunk, RunContext
from _shared.scenario import Step, execute_steps


class BaseAdapter:
    """Common mock-mode driver. Subclasses map steps to native chunks and back."""

    name = "base"

    async def native_stream(self, steps: list[Step]) -> AsyncIterator[NativeChunk]:
        for step in steps:
            for chunk in self.to_native(step):
                yield chunk

    def to_native(self, step: Step) -> Iterable[NativeChunk]:  # pragma: no cover - abstract
        raise NotImplementedError

    def normalize(self, chunk: NativeChunk) -> list[dict[str, Any]]:  # pragma: no cover
        raise NotImplementedError

    async def emit_simple(self, ctx: RunContext, kind: str, data: dict[str, Any]) -> None:
        if kind == "reasoning":
            await ctx.emit(
                "reasoning.delta",
                {
                    "block_id": f"rsn_{ctx.run_id[-8:]}",
                    "delta": data["delta"],
                    "status": "done" if data.get("done") else "thinking",
                },
            )
        elif kind == "plan":
            await ctx.emit(
                "plan.update", {"plan_id": f"plan_{ctx.run_id[-8:]}", "steps": data["steps"]}
            )
        elif kind == "text":
            await ctx.emit("text.delta", {"message_id": ctx.message_id, "delta": data["delta"]})

    async def execute(self, ctx: RunContext) -> None:
        live = getattr(self, "live_runner", None)
        if ctx.run.metadata.get("mode") == "live" and live is not None:
            await live(ctx)
            return
        await execute_steps(ctx, self)

    def stream(self, ctx: RunContext) -> AsyncIterator[NativeChunk]:  # pragma: no cover
        return self.native_stream(scenario_steps_for(ctx))


def scenario_steps_for(ctx: RunContext) -> list[Step]:
    from _shared.scenario import scenario_steps

    return scenario_steps(str(ctx.run.metadata.get("scenario", "approval")), ctx.run.message)


def passthrough(step: Step, kind_prefix: str = "") -> NativeChunk:
    return NativeChunk(kind=kind_prefix + step.kind, data=dict(step.data))
