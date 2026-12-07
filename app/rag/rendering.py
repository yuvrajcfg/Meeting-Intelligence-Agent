from datetime import datetime

from app.rag.metadata import (
    metadata_chunk_index,
    metadata_text,
    metadata_timestamp,
)
from app.rag.retrieval import RetrievedChunk
from app.schemas.chat import ChatSource

EVIDENCE_REQUEST_PHRASES = (
    "show evidence",
    "show the evidence",
    "show me the evidence",
    "show supporting evidence",
    "show the supporting evidence",
    "show supporting text",
    "show the supporting text",
    "show me the supporting text",
    "show source content",
    "show the source content",
    "show me the source content",
    "show source excerpt",
    "show the source excerpt",
    "show full transcript",
    "show the full transcript",
    "show full chunk",
    "show the full chunk",
)


def _format_date(value: datetime | None) -> str:
    return value.isoformat() if value is not None else "not specified"


def _requests_evidence(question: str) -> bool:
    normalized = " ".join(question.casefold().split())
    return any(phrase in normalized for phrase in EVIDENCE_REQUEST_PHRASES)


def render_sources(
    question: str,
    retrieved: list[RetrievedChunk],
) -> tuple[list[ChatSource], str]:
    sources: list[ChatSource] = []
    context_sections: list[str] = []
    include_evidence = _requests_evidence(question)

    for chunk in retrieved:
        metadata = chunk.document.metadata
        source_title = chunk.meeting_title or "Meeting Transcript"
        source_id = f"S{len(sources) + 1}"
        sources.append(
            ChatSource(
                source_id=source_id,
                meeting_id=chunk.meeting_id,
                meeting_title=source_title,
                meeting_date=chunk.meeting_date,
                chunk_index=metadata_chunk_index(metadata),
                speaker_name=metadata_text(
                    metadata,
                    "speaker_name",
                    "speaker",
                ),
                timestamp=metadata_timestamp(metadata),
                excerpt=chunk.document.page_content if include_evidence else None,
            )
        )
        context_sections.append(
            f"[{source_id}] Meeting: {source_title}\n"
            f"Meeting date: {_format_date(chunk.meeting_date)}\n"
            f"Transcript excerpt:\n{chunk.document.page_content}"
        )

    return sources, "\n\n".join(context_sections)


def render_ask_sources(sources: list[ChatSource]) -> list[str]:
    rendered: list[str] = []
    for source in sources:
        fields = [f"[{source.source_id}] {source.meeting_title}"]
        if source.chunk_index is not None:
            fields.append(f"Chunk {source.chunk_index}")
        if source.speaker_name:
            fields.append(source.speaker_name)
        if source.timestamp:
            fields.append(source.timestamp)
        source_text = " | ".join(fields)
        if source.excerpt is not None:
            source_text = f"{source_text}\nEvidence: {source.excerpt}"
        rendered.append(source_text)
    return rendered
