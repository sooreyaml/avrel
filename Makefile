.PHONY: lint-py format-py format-check-py typecheck-py test-py parity sync-py check-py
# The workspace filesystem does not support hardlinks; copy instead and silence uv's warning.
export UV_LINK_MODE ?= copy

PY_DIRS := packages/protocol-py examples/backends

sync-py:
	@for d in $(PY_DIRS); do echo "==> uv sync ($$d)"; (cd $$d && uv sync) || exit 1; done

lint-py:
	@for d in $(PY_DIRS); do echo "==> ruff check ($$d)"; (cd $$d && uv run ruff check .) || exit 1; done

format-py:
	@for d in $(PY_DIRS); do echo "==> ruff format ($$d)"; (cd $$d && uv run ruff format .) || exit 1; done

format-check-py:
	@for d in $(PY_DIRS); do echo "==> ruff format --check ($$d)"; (cd $$d && uv run ruff format --check .) || exit 1; done

typecheck-py:
	@for d in $(PY_DIRS); do echo "==> mypy --strict ($$d)"; (cd $$d && uv run mypy --strict) || exit 1; done

test-py:
	@for d in $(PY_DIRS); do echo "==> pytest ($$d)"; (cd $$d && uv run pytest) || exit 1; done

# FR-PRO-04: bidirectional TS Zod <-> Python Pydantic JSON Schema parity (wired in Phase 1, AVR-009).
parity: build-protocol
	@if [ -f packages/protocol/dist/schema.json ]; then \
		(cd packages/protocol-py && uv run pytest tests/test_schema_parity.py); \
	else \
		echo "parity: skipped (packages/protocol/dist/schema.json not generated yet; arrives in AVR-007/AVR-009)"; \
	fi

build-protocol:
	@pnpm --filter @avrel/protocol build

check-py: lint-py format-check-py typecheck-py test-py
