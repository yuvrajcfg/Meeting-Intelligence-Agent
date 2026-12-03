from collections.abc import Mapping
from typing import Any


def metadata_text(metadata: Mapping[str, Any], *keys: str) -> str | None:
    for key in keys:
        value = metadata.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def metadata_chunk_index(metadata: Mapping[str, Any]) -> int | None:
    value = metadata.get("chunk_index")
    if value is None:
        value = metadata.get("chunk_id")
    if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
        return value
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def metadata_timestamp(metadata: Mapping[str, Any]) -> str | None:
    timestamp = metadata_text(metadata, "timestamp")
    if timestamp:
        return timestamp
    start = metadata_text(metadata, "start_timestamp", "start_time")
    end = metadata_text(metadata, "end_timestamp", "end_time")
    if start and end:
        return f"{start} - {end}"
    return start or end
