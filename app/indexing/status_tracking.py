from datetime import datetime
from uuid import UUID

from app.repositories.protocols import MeetingRepository
from app.schemas.meeting import IndexingStatus, MeetingIndexStatusResponse

def mark_processing(
    repository: MeetingRepository,
    meeting_id: int,
    task_id: UUID,
) -> None:
    repository.set_indexing_status(meeting_id, task_id, "processing")


def mark_ready(
    repository: MeetingRepository,
    meeting_id: int,
    task_id: UUID,
    *,
    indexed_at: datetime,
    chunk_count: int,
) -> None:
    repository.set_indexing_status(
        meeting_id,
        task_id,
        "ready",
        indexed_at=indexed_at,
        chunk_count=chunk_count,
    )


def mark_failed(
    repository: MeetingRepository,
    meeting_id: int,
    task_id: UUID,
    error: str,
) -> None:
    repository.set_indexing_status(meeting_id, task_id, "failed", error)


def get_meeting_index_status(
    meeting_id: int,
    task_id: UUID | None,
    stored_status: IndexingStatus,
    stored_error: str | None,
) -> MeetingIndexStatusResponse:
    if task_id is None:
        return MeetingIndexStatusResponse(
            meeting_id=meeting_id,
            task_id=None,
            status="not_indexed",
        )

    error = stored_error
    status = stored_status
    if status == "failed" and error is None:
        error = "Indexing failed. Check FastAPI logs."
    return MeetingIndexStatusResponse(
        meeting_id=meeting_id,
        task_id=task_id,
        status=status,
        error=error,
    )
