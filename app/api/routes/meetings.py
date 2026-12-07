import asyncio
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import logging
from pathlib import Path as FilePath
from time import monotonic
from typing import Annotated
from uuid import uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Path,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse

from app.api.dependencies import get_meeting_repository
from app.config import get_settings
from app.rag.vector_store import CHROMA_COLLECTION_NAME
from app.repositories.protocols import MeetingRepository as MeetingRepositoryProtocol
from app.indexing.background_tasks import (
    cleanup_meeting_vectors,
    start_meeting_index,
)
from app.indexing.status_tracking import get_meeting_index_status
from app.services.transcripts import (
    MAX_UPLOAD_BYTES,
    MAX_UPLOAD_FILES,
    TranscriptExtractionError,
    UnsupportedTranscriptFormatError,
    extract_transcript,
    store_cleaned_transcript,
    store_original_transcript,
)
from app.schemas.meeting import (
    MeetingCreate,
    MeetingDeleteResponse,
    MeetingIndexStatusResponse,
    MeetingIndexSummaryListResponse,
    MeetingListResponse,
    MeetingResponse,
    MeetingUploadMetadata,
    MeetingUpdate,
)

router = APIRouter(prefix="/meetings")
logger = logging.getLogger(__name__)
RepositoryDependency = Annotated[
    MeetingRepositoryProtocol,
    Depends(get_meeting_repository),
]


@dataclass(frozen=True)
class PreparedTranscriptUpload:
    filename: str
    title: str
    content: bytes
    transcript: str


async def _prepare_transcript_uploads(
    files: list[UploadFile],
) -> list[PreparedTranscriptUpload]:
    try:
        if not files:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Select at least one transcript file.",
            )
        if len(files) > MAX_UPLOAD_FILES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Upload no more than {MAX_UPLOAD_FILES} files at once.",
            )

        prepared: list[PreparedTranscriptUpload] = []
        for file in files:
            filename = file.filename or ""
            original_name = FilePath(filename).name
            title = FilePath(original_name).stem.strip()
            if not title or len(title) > 200 or len(original_name) > 255:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=(
                        "Each uploaded filename must produce a title of 1 to 200 "
                        "characters and be no longer than 255 characters."
                    ),
                )

            content = await file.read(MAX_UPLOAD_BYTES + 1)
            if len(content) > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f'"{original_name}" exceeds the 10 MB per-file limit.',
                )
            try:
                transcript = extract_transcript(filename, content)
            except UnsupportedTranscriptFormatError as error:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail=f'"{original_name}": {error}',
                ) from error
            except TranscriptExtractionError as error:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f'"{original_name}": {error}',
                ) from error
            prepared.append(
                PreparedTranscriptUpload(
                    filename=original_name,
                    title=title,
                    content=content,
                    transcript=transcript,
                )
            )
        return prepared
    finally:
        for file in files:
            await file.close()


def _remove_stored_uploads(paths: list[FilePath]) -> None:
    for path in reversed(paths):
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.exception("Could not remove incomplete transcript file %s", path)


async def _upload_transcripts(
    files: list[UploadFile],
    repository: MeetingRepositoryProtocol,
    background_tasks: BackgroundTasks,
) -> list[MeetingResponse]:
    prepared_uploads = await _prepare_transcript_uploads(files)
    settings = get_settings()
    created_records: list[MeetingResponse] = []
    stored_paths: list[FilePath] = []

    try:
        for upload in prepared_uploads:
            record = repository.create(
                MeetingCreate(title=upload.title, transcript=upload.transcript),
                uuid4(),
            )
            created_records.append(record)
            original_file_path = store_original_transcript(
                meeting_id=record.id,
                filename=upload.filename,
                content=upload.content,
                storage_directory=settings.transcript_storage_directory,
            )
            stored_paths.append(original_file_path)
            cleaned_text_path = store_cleaned_transcript(
                original_file_path=original_file_path,
                transcript=upload.transcript,
            )
            stored_paths.append(cleaned_text_path)
            repository.set_upload_metadata(
                record.id,
                MeetingUploadMetadata(
                    file_name=upload.filename,
                    file_type=FilePath(upload.filename).suffix.lower(),
                    file_size=len(upload.content),
                    uploaded_at=datetime.now(timezone.utc),
                    original_file_path=str(original_file_path),
                    cleaned_text_path=str(cleaned_text_path),
                    chroma_collection=CHROMA_COLLECTION_NAME,
                ),
            )
    except Exception as error:
        _remove_stored_uploads(stored_paths)
        for record in reversed(created_records):
            repository.delete(record.id)
        if isinstance(error, OSError):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="The original transcript could not be stored locally.",
            ) from error
        raise

    return [
        start_meeting_index(repository, record, settings, background_tasks)
        for record in created_records
    ]


@router.post(
    "",
    response_model=MeetingResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_meeting(
    meeting: MeetingCreate,
    repository: RepositoryDependency,
    background_tasks: BackgroundTasks,
) -> MeetingResponse:
    record = repository.create(meeting, uuid4())
    return start_meeting_index(repository, record, get_settings(), background_tasks)


@router.post(
    "/upload",
    response_model=MeetingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_meeting(
    repository: RepositoryDependency,
    background_tasks: BackgroundTasks,
    file: Annotated[UploadFile, File(...)],
) -> MeetingResponse:
    meetings = await _upload_transcripts([file], repository, background_tasks)
    return meetings[0]


@router.post(
    "/upload/batch",
    response_model=list[MeetingResponse],
    status_code=status.HTTP_201_CREATED,
)
async def upload_multiple_meetings(
    repository: RepositoryDependency,
    background_tasks: BackgroundTasks,
    files: Annotated[list[UploadFile], File(...)],
) -> list[MeetingResponse]:
    return await _upload_transcripts(files, repository, background_tasks)


@router.get("", response_model=MeetingListResponse)
def list_meetings(
    repository: RepositoryDependency,
    search: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> MeetingListResponse:
    items, total = repository.list(search=search, offset=offset, limit=limit)
    return MeetingListResponse(items=items, total=total, offset=offset, limit=limit)


@router.get(
    "/index-status",
    response_model=MeetingIndexSummaryListResponse,
)
def list_meeting_index_status(
    repository: RepositoryDependency,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> MeetingIndexSummaryListResponse:
    items, total = repository.list_index_status(offset=offset, limit=limit)
    resolved_items = []
    for item in items:
        status_response = get_meeting_index_status(
            item.meeting_id,
            item.indexing_task_id,
            item.indexing_status,
            item.indexing_error,
        )
        resolved_items.append(
            item.model_copy(
                update={
                    "indexing_status": status_response.status,
                    "indexing_error": status_response.error,
                }
            )
        )
    items = resolved_items
    return MeetingIndexSummaryListResponse(
        items=items,
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get("/{meeting_id}/index-status/events")
def stream_meeting_indexing_status(
    meeting_id: Annotated[int, Path(ge=1)],
    repository: RepositoryDependency,
) -> StreamingResponse:
    repository.get(meeting_id)

    async def events() -> AsyncIterator[str]:
        previous_payload: str | None = None
        last_heartbeat = monotonic()
        while True:
            meeting = repository.get(meeting_id)
            status_response = get_meeting_index_status(
                meeting.id,
                meeting.indexing_task_id,
                meeting.indexing_status,
                meeting.indexing_error,
            )
            serialized_payload = json.dumps(
                status_response.model_dump(mode="json")
            )
            if serialized_payload != previous_payload:
                yield f"data: {serialized_payload}\n\n"
                previous_payload = serialized_payload
            if status_response.status not in ("pending", "processing"):
                return
            if monotonic() - last_heartbeat >= 15:
                yield ": keep-alive\n\n"
                last_heartbeat = monotonic()
            await asyncio.sleep(0.5)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/{meeting_id}", response_model=MeetingResponse)
def get_meeting(
    meeting_id: Annotated[int, Path(ge=1)],
    repository: RepositoryDependency,
) -> MeetingResponse:
    return repository.get(meeting_id)


@router.get(
    "/{meeting_id}/index-status",
    response_model=MeetingIndexStatusResponse,
)
def get_meeting_indexing_status(
    meeting_id: Annotated[int, Path(ge=1)],
    repository: RepositoryDependency,
) -> MeetingIndexStatusResponse:
    meeting = repository.get(meeting_id)
    return get_meeting_index_status(
        meeting.id,
        meeting.indexing_task_id,
        meeting.indexing_status,
        meeting.indexing_error,
    )


@router.post(
    "/{meeting_id}/index",
    response_model=MeetingResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def reindex_meeting(
    meeting_id: Annotated[int, Path(ge=1)],
    repository: RepositoryDependency,
    background_tasks: BackgroundTasks,
) -> MeetingResponse:
    record = repository.queue_indexing(meeting_id, uuid4())
    settings = get_settings()
    return start_meeting_index(repository, record, settings, background_tasks)


@router.put("/{meeting_id}", response_model=MeetingResponse)
def update_meeting(
    meeting_id: Annotated[int, Path(ge=1)],
    meeting: MeetingUpdate,
    repository: RepositoryDependency,
    background_tasks: BackgroundTasks,
) -> MeetingResponse:
    record = repository.update(meeting_id, meeting, uuid4())
    return start_meeting_index(
        repository,
        record,
        get_settings(),
        background_tasks,
    )


@router.delete(
    "/{meeting_id}",
    response_model=MeetingDeleteResponse,
)
def delete_meeting(
    meeting_id: Annotated[int, Path(ge=1)],
    repository: RepositoryDependency,
) -> MeetingDeleteResponse:
    deleted = repository.delete(meeting_id)
    settings = get_settings()
    task_id, error = cleanup_meeting_vectors(meeting_id, settings)
    return deleted.model_copy(
        update={
            "vector_cleanup_task_id": task_id,
            "vector_cleanup_status": (
                "failed"
                if error
                else "deleted"
            ),
            "vector_cleanup_error": error,
        }
    )
