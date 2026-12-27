"""Shared FastAPI runtime for Avrel reference backends (AVR-015)."""

from avrel_protocol import PROTOCOL_VERSION

from _shared.router import AvrelRuntime, create_app, create_avrel_router
from _shared.store import AvrelRunStore

__all__ = [
    "PROTOCOL_VERSION",
    "AvrelRunStore",
    "AvrelRuntime",
    "create_app",
    "create_avrel_router",
]
