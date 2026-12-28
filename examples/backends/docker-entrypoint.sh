#!/bin/sh
set -eu
runtime="${AVREL_RUNTIME:-raw_sdk}"
case "$runtime" in
  raw_sdk|langgraph|pydantic_ai|strands) ;;
  *)
    echo "Unsupported AVREL_RUNTIME: $runtime" >&2
    exit 1
    ;;
esac
# The reference store is in memory, so run exactly one worker.
exec uvicorn "fastapi_${runtime}.app:app" \
  --host 0.0.0.0 \
  --port 8000 \
  --workers 1 \
  --ws websockets \
  --no-server-header \
  --timeout-keep-alive 300
