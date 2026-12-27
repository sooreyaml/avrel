"""Avrel protocol (Python). Schemas land in Phase 1 (AVR-008)."""

from importlib.metadata import PackageNotFoundError, version

PROTOCOL_VERSION: int = 1

try:
    __version__ = version("avrel-protocol")
except PackageNotFoundError:  # pragma: no cover - running from a source checkout
    __version__ = "0.0.0"

__all__ = ["PROTOCOL_VERSION", "__version__"]
