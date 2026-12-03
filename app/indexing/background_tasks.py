import logging
from datetime import datetime, timezone
from threading import Lock
from uuid import UUID

from fastapi import BackgroundTasks

from app.config import Settings
from app.exceptions import MeetingNotFoundError
from app.indexing.ingestion import ingest_transcript
from app.indexing.status_tracking import mark_failed, mark_processing, mark_ready
from app.rag.vector_store import CHROMA_COLLECTION_NAME, create_chroma_client
from app.repositories.protocols import MeetingRepository
from app.schemas.meeting import MeetingResponse

logger = logging.getLogger(__name__)
_meeting_locks: dict[int, Lock] = {}
_meeting_locks_guard = Lock()


def _meeting_lock(meeting_id: int) -> Lock:
    with _meeting_locks_guard:
        lock = _meeting_locks.get(meeting_id)
        if lock is None:
            lock = Lock()
            _meeting_locks[meeting_id] = lock
        return lock


def start_meeting_index(
    repository: MeetingRepository,
    meeting: MeetingResponse,
    settings: Settings,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingResponse:
    if background_tasks is not None:
        background_tasks.add_task(index_meeting, repository, meeting, settings)
        return repository.get(meeting.id)
    return index_meeting(repository, meeting, settings)


def index_meeting(
    repository: MeetingRepository,
    meeting: MeetingResponse,
    settings: Settings,
) -> MeetingResponse:
    task_id = meeting.indexing_task_id
    if task_id is None:
        raise ValueError("The meeting must have an indexing task ID before indexing.")

    with _meeting_lock(meeting.id):
        try:
            current_meeting = repository.get(meeting.id)
        except MeetingNotFoundError:
            return meeting
        if current_meeting.indexing_task_id != task_id:
            return current_meeting

        mark_processing(repository, meeting.id, task_id)
        try:
            indexed_at = datetime.now(timezone.utc)
            chunk_count = ingest_transcript(
                settings=settings,
                meeting_id=meeting.id,
                task_id=task_id,
                title=meeting.title,
                transcript=meeting.transcript,
                meeting_date=meeting.meeting_date,
                file_name=current_meeting.file_name,
                file_type=current_meeting.file_type,
                file_size=current_meeting.file_size,
                uploaded_at=current_meeting.uploaded_at,
                indexed_at=indexed_at,
                original_file_path=current_meeting.original_file_path,
                cleaned_text_path=current_meeting.cleaned_text_path,
            )
        except Exception as error:
            message = (
                f"Local indexing failed ({type(error).__name__}). Check FastAPI logs."
            )
            logger.exception("Local indexing failed for meeting %s", meeting.id)
            mark_failed(repository, meeting.id, task_id, message)
        else:
            mark_ready(
                repository,
                meeting.id,
                task_id,
                indexed_at=indexed_at,
                chunk_count=chunk_count,
            )
        try:
            return repository.get(meeting.id)
        except MeetingNotFoundError:
            return meeting


def cleanup_meeting_vectors(
    meeting_id: int,
    settings: Settings,
) -> tuple[None, str | None]:
    try:
        with _meeting_lock(meeting_id):
            collection = create_chroma_client(settings).get_or_create_collection(
                name=CHROMA_COLLECTION_NAME,
                metadata={"hnsw:space": "cosine"},
            )
            collection.delete(where={"meeting_id": meeting_id})
    except Exception as error:
        logger.exception("Local vector cleanup failed for meeting %s", meeting_id)
        return None, f"Local vector cleanup failed ({type(error).__name__})."
    return None, None
