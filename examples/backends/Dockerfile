# syntax=docker/dockerfile:1
# Build from the repository root:
#   docker build -f examples/backends/Dockerfile -t avrel-backend .
FROM python:3.12-slim AS builder
COPY --from=ghcr.io/astral-sh/uv:0.13.8 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY packages/protocol-py ./packages/protocol-py
COPY examples/backends/pyproject.toml examples/backends/uv.lock ./examples/backends/
RUN cd examples/backends && uv sync --frozen --no-dev --no-editable

FROM python:3.12-slim AS runner
ENV PATH=/app/examples/backends/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    AVREL_MODE=mock \
    AVREL_RUNTIME=raw_sdk
RUN groupadd --system --gid 10001 avrel \
    && useradd --system --uid 10001 --gid avrel --no-create-home --shell /usr/sbin/nologin avrel
WORKDIR /app/examples/backends
COPY --from=builder /app/examples/backends/.venv /app/examples/backends/.venv
COPY --from=builder /app/packages/protocol-py /app/packages/protocol-py
COPY examples/backends/_shared ./_shared
COPY examples/backends/fastapi_raw_sdk ./fastapi_raw_sdk
COPY examples/backends/fastapi_langgraph ./fastapi_langgraph
COPY examples/backends/fastapi_pydantic_ai ./fastapi_pydantic_ai
COPY examples/backends/fastapi_strands ./fastapi_strands
COPY examples/backends/docker-entrypoint.sh /usr/local/bin/avrel-backend
RUN chmod 755 /usr/local/bin/avrel-backend
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).close()"]
ENTRYPOINT ["/usr/local/bin/avrel-backend"]
