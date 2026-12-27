import avrel_protocol
from avrel_protocol import PROTOCOL_VERSION


def test_protocol_version() -> None:
    assert PROTOCOL_VERSION == 1


async def test_asyncio_mode_auto() -> None:
    assert avrel_protocol.__version__
