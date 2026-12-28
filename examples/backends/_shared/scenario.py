"""Deterministic reference scenario shared by all four backends (mock mode, zero API keys).

The scenario mirrors the PR-review fixture: reasoning, a plan, a read-only tool call, a guarded
write tool that pauses for human approval, then a summary and completion. Each backend adapter
expresses these steps as its runtime's *native* chunk shapes and normalises them back to Avrel
events, which is what proves frontend portability across runtimes.

Scenario selection via `run.create.metadata.scenario`:
- `approval` (default): pauses on a HITL approval gate.
- `question`: pauses on a HITL question gate.
- `hold`: streams one delta then waits until cancelled (cancellation tests).
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Literal

StepKind = Literal[
    "reasoning",
    "plan",
    "tool_start",
    "tool_args_delta",
    "tool_result",
    "approval",
    "question",
    "text",
    "hold",
    "subagent",
]


@dataclass
class Step:
    kind: StepKind
    data: dict[str, Any] = field(default_factory=dict)


def scenario_steps(scenario: str, user_message: str) -> list[Step]:
    if scenario == "hold":
        return [
            Step("text", {"delta": "Working on it"}),
            Step("hold", {}),
        ]
    if scenario == "question":
        return [
            Step("reasoning", {"delta": "I need to know which environment to inspect."}),
            Step(
                "question",
                {
                    "kind": "single",
                    "title": "Which environment?",
                    "questions": [
                        {
                            "id": "env",
                            "prompt": "Which environment should I inspect?",
                            "kind": "single",
                            "options": [
                                {"id": "staging", "label": "Staging"},
                                {"id": "production", "label": "Production"},
                            ],
                        }
                    ],
                },
            ),
            Step("text", {"delta": "Thanks, inspecting the selected environment."}),
        ]
    summary = "Reviewed the change"
    if user_message.strip():
        summary = f"Reviewed the change for: {user_message.strip()[:80]}"
    return [
        Step("reasoning", {"delta": "Reviewing the pull request. "}),
        Step("reasoning", {"delta": "I'll inspect the diff and run tests.", "done": True}),
        Step(
            "plan",
            {
                "steps": [
                    {"id": "s1", "title": "Fetch pull request diff", "status": "active"},
                    {"id": "s2", "title": "Run tests", "status": "pending"},
                    {"id": "s3", "title": "Push fix", "status": "pending"},
                ]
            },
        ),
        Step("tool_start", {"call": "diff", "name": "github.get_diff"}),
        Step("tool_args_delta", {"call": "diff", "delta": '{"pull_'}),
        Step("tool_args_delta", {"call": "diff", "delta": 'number": 482}'}),
        Step("tool_result", {"call": "diff", "output": {"files_changed": 3}, "is_error": False}),
        Step(
            "plan",
            {
                "steps": [
                    {"id": "s1", "title": "Fetch pull request diff", "status": "done"},
                    {"id": "s2", "title": "Run tests", "status": "active"},
                    {"id": "s3", "title": "Push fix", "status": "pending"},
                ]
            },
        ),
        Step(
            "subagent",
            {"id": "tests", "name": "Test runner", "status": "running"},
        ),
        Step(
            "tool_result",
            {
                "call": "tests",
                "output": {"passed": 41, "failed": 1},
                "is_error": False,
                "subagent": True,
            },
        ),
        Step("subagent", {"id": "tests", "name": "Test runner", "status": "completed"}),
        Step(
            "plan",
            {
                "steps": [
                    {"id": "s1", "title": "Fetch pull request diff", "status": "done"},
                    {"id": "s2", "title": "Run tests", "status": "done"},
                    {"id": "s3", "title": "Push fix", "status": "active"},
                ]
            },
        ),
        Step(
            "approval",
            {
                "call": "push",
                "tool_name": "github.push_commit",
                "args": {"branch": "fix/retry-backoff", "message": "fix: cap retry backoff"},
                "editable_fields": ["message"],
            },
        ),
        Step("text", {"delta": summary + ". "}),
        Step("text", {"delta": "The remaining changes look good to merge."}),
    ]


async def execute_steps(ctx: Any, adapter: Any) -> None:
    """Interpret scenario steps, letting `adapter` translate native chunks to Avrel events."""
    scenario = str(ctx.run.metadata.get("scenario", "approval"))
    steps = scenario_steps(scenario, ctx.run.message)
    await ctx.emit(
        "run.start",
        {
            "input_message_id": ctx.run.message_id,
            "model": f"{adapter.name}-reference",
            "connectors": [
                {"id": "github", "name": "GitHub", "status": "connected", "latency_ms": 28},
                {"id": "ci", "name": "CI Runner", "status": "connected", "latency_ms": 41},
            ],
            "metadata": {"mode": "mock"},
        },
    )
    calls: dict[str, str] = {}
    args_text: dict[str, str] = {}
    child_run_id: str | None = None

    async for chunk in adapter.native_stream(steps):
        native = adapter.normalize(chunk)
        for item in native:
            kind = item["kind"]
            data = item["data"]
            if kind == "hold":
                await asyncio.Event().wait()
            elif kind == "tool_start":
                call_id = f"call_{data['call']}_{ctx.run_id[-8:]}"
                calls[data["call"]] = call_id
                args_text[data["call"]] = ""
                await ctx.emit(
                    "tool.call",
                    {"call_id": call_id, "name": data["name"], "args": {}, "status": "pending"},
                )
            elif kind == "tool_args_delta":
                args_text[data["call"]] += data["delta"]
                await ctx.emit(
                    "tool.call",
                    {
                        "call_id": calls[data["call"]],
                        "name": "github.get_diff",
                        "args": args_text[data["call"]],
                        "status": "pending",
                    },
                )
            elif kind == "tool_args_done":
                await ctx.emit(
                    "tool.call",
                    {
                        "call_id": calls[data["call"]],
                        "name": "github.get_diff",
                        "args": data["args"],
                        "status": "running",
                    },
                )
            elif kind == "subagent":
                if child_run_id is None:
                    child_run_id = f"{ctx.run_id}_sub_{data['id']}"
                    await ctx.emit(
                        "run.start",
                        {"input_message_id": ctx.run.message_id},
                        run_id=child_run_id,
                        parent_run_id=ctx.run_id,
                    )
                await ctx.emit(
                    "subagent.status",
                    {
                        "subagent_id": f"sub_{data['id']}",
                        "name": data["name"],
                        "status": "spawned" if data["status"] == "running" else data["status"],
                        "child_run_id": child_run_id,
                    },
                )
                if data["status"] == "running":
                    await ctx.emit(
                        "subagent.status",
                        {
                            "subagent_id": f"sub_{data['id']}",
                            "name": data["name"],
                            "status": "running",
                            "child_run_id": child_run_id,
                        },
                    )
            elif kind == "tool_result":
                if data.get("subagent") and child_run_id is not None:
                    call_id = f"call_{data['call']}_{ctx.run_id[-8:]}"
                    calls[data["call"]] = call_id
                    await ctx.emit(
                        "tool.call",
                        {
                            "call_id": call_id,
                            "name": "ci.run_tests",
                            "args": {"ref": "refs/pull/482/head"},
                            "status": "running",
                        },
                        run_id=child_run_id,
                        parent_run_id=ctx.run_id,
                    )
                    await ctx.emit(
                        "tool.result",
                        {
                            "call_id": call_id,
                            "output": data["output"],
                            "is_error": data["is_error"],
                        },
                        run_id=child_run_id,
                        parent_run_id=ctx.run_id,
                    )
                    await ctx.emit(
                        "run.end",
                        {"status": "completed"},
                        run_id=child_run_id,
                        parent_run_id=ctx.run_id,
                    )
                else:
                    await ctx.emit(
                        "tool.result",
                        {
                            "call_id": calls[data["call"]],
                            "output": data["output"],
                            "is_error": data["is_error"],
                        },
                    )
            elif kind == "approval":
                call_id = f"call_{data['call']}_{ctx.run_id[-8:]}"
                calls[data["call"]] = call_id
                decision = await ctx.request_approval(
                    tool_name=data["tool_name"],
                    args=data["args"],
                    call_id=call_id,
                    title="Push the fix?",
                    editable_fields=data.get("editable_fields"),
                )
                verdict = decision.get("decision")
                if verdict == "denied":
                    await adapter.emit_simple(
                        ctx,
                        "plan",
                        {
                            "steps": [
                                {"id": "s1", "title": "Fetch pull request diff", "status": "done"},
                                {"id": "s2", "title": "Run tests", "status": "done"},
                                {"id": "s3", "title": "Push fix", "status": "skipped"},
                            ]
                        },
                    )
                    await ctx.emit(
                        "text.delta",
                        {"message_id": ctx.message_id, "delta": "Okay, I won't push the fix."},
                    )
                    await ctx.emit("run.end", {"status": "completed"})
                    return
                args = decision.get("edited_args") or data["args"]
                await ctx.emit(
                    "tool.call",
                    {
                        "call_id": call_id,
                        "name": data["tool_name"],
                        "args": args,
                        "status": "running",
                    },
                )
                await ctx.emit(
                    "tool.result",
                    {"call_id": call_id, "output": {"commit": "4f1c2ab"}, "is_error": False},
                )
                await adapter.emit_simple(
                    ctx,
                    "plan",
                    {
                        "steps": [
                            {"id": "s1", "title": "Fetch pull request diff", "status": "done"},
                            {"id": "s2", "title": "Run tests", "status": "done"},
                            {"id": "s3", "title": "Push fix", "status": "done"},
                        ]
                    },
                )
            elif kind == "question":
                from _shared.ids import new_id

                request_id = new_id("hitl")
                ctx.store.open_hitl(ctx.run_id, request_id, "question")
                await ctx.emit(
                    "hitl.question_request",
                    {
                        "request_id": request_id,
                        "kind": data["kind"],
                        "title": data["title"],
                        "questions": data.get("questions", []),
                    },
                )
                await ctx.store.wait_for_hitl(request_id)
            elif kind in {"reasoning", "plan", "text"}:
                await adapter.emit_simple(ctx, kind, data)
            else:  # pragma: no cover - defensive
                raise ValueError(f"unknown step kind {kind}")
    await ctx.emit("run.end", {"status": "completed"})
