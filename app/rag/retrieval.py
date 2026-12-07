import logging
from dataclasses import dataclass
from datetime import datetime

from langchain_core.documents import Document

from app.config import Settings
from app.exceptions import MeetingNotFoundError
from app.rag.metadata import metadata_text
from app.rag.vector_store import create_vector_store
from app.repositories.protocols import MeetingRepository

logger = logging.getLogger(__name__)
DEFAULT_TOP_K = 4


@dataclass(frozen=True)
class RetrievedChunk:
    document: Document
    meeting_id: int
    meeting_title: str | None
    meeting_date: datetime | None


def search_documents(
    question: str,
    settings: Settings,
    *,
    top_k: int = DEFAULT_TOP_K,
) -> list[Document]:
    vector_store = create_vector_store(settings)
    return vector_store.similarity_search(question, k=top_k)


def retrieve_documents(
    *,
    question: str,
    repository: MeetingRepository,
    settings: Settings,
    top_k: int = DEFAULT_TOP_K,
    documents: list[Document] | None = None,
) -> list[RetrievedChunk]:
    candidates = (
        documents
        if documents is not None
        else search_documents(question, settings, top_k=top_k)
    )
    retrieved: list[RetrievedChunk] = []

    for document in candidates:
        metadata = document.metadata
        meeting_id = int(metadata["meeting_id"])
        meeting_title = metadata_text(
            metadata,
            "transcript_name",
            "meeting_title",
        )
        meeting_date = None
        meeting = None

        try:
            meeting = repository.get(meeting_id)
        except MeetingNotFoundError:
            if not metadata.get("indexing_task_id"):
                continue
            meeting_date_value = metadata_text(metadata, "meeting_date")
            if meeting_date_value:
                try:
                    meeting_date = datetime.fromisoformat(meeting_date_value)
                except ValueError:
                    logger.warning(
                        "Ignoring invalid meeting date metadata for meeting %s",
                        meeting_id,
                    )
        else:
            if str(meeting.indexing_task_id) != metadata.get("indexing_task_id"):
                continue
            if meeting.indexing_status not in ("ready", "pending", "processing"):
                continue
            if meeting.indexing_status != "ready":
                continue
            meeting_title = meeting_title or meeting.title
            meeting_date = meeting.meeting_date

        retrieved.append(
            RetrievedChunk(
                document=document,
                meeting_id=meeting.id if meeting is not None else meeting_id,
                meeting_title=meeting_title,
                meeting_date=meeting_date,
            )
        )

    return retrieved
