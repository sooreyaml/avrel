import fastapi

from _shared import PROTOCOL_VERSION


def test_shared_imports_protocol() -> None:
    assert PROTOCOL_VERSION == 1


async def test_fastapi_available() -> None:
    assert fastapi.__version__
