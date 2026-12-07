from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncIterator
from uuid import UUID, uuid4

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.config import get_settings
from app.exceptions import MeetingNotFoundError
from app.rag.vector_store import CHROMA_COLLECTION_NAME
from app.rag.vector_store import create_chroma_client
from app.repositories.meeting_repository import InMemoryMeetingRepository
from app.repositories.protocols import MeetingRepository
from app.repositories.sqlserver_meeting_repository import SqlServerMeetingRepository
from app.schemas.meeting import MeetingResponse


def create_app() -> FastAPI:
    settings = get_settings()
    if settings.database_backend == "sqlserver":
        if not settings.sqlserver_connection_string:
            raise ValueError(
                "SQLSERVER_CONNECTION_STRING is required when DATABASE_BACKEND=sqlserver."
            )
        repository: MeetingRepository = SqlServerMeetingRepository(
            settings.sqlserver_connection_string
        )
    else:
        repository = InMemoryMeetingRepository()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        try:
            if isinstance(repository, SqlServerMeetingRepository):
                repository.check_connection()
            elif isinstance(repository, InMemoryMeetingRepository):
                root = Path(settings.transcript_storage_directory)
                if not root.is_absolute():
                    root = Path(__file__).resolve().parent.parent / root
                meeting_directories = (
                    sorted(root.glob("meeting_*")) if root.is_dir() else []
                )
                vector_collection = create_chroma_client(settings).get_or_create_collection(
                    name=CHROMA_COLLECTION_NAME,
                    metadata={"hnsw:space": "cosine"},
                )
                for meeting_directory in meeting_directories:
                    try:
                        meeting_id = int(meeting_directory.name.removeprefix("meeting_"))
                    except ValueError:
                        continue
                    cleaned_files = sorted(meeting_directory.glob("*.cleaned.txt"))
                    if not cleaned_files:
                        continue
                    cleaned_path = cleaned_files[0]
                    original_name = cleaned_path.name.removesuffix(".cleaned.txt")
                    original_path = meeting_directory / original_name
                    transcript = cleaned_path.read_text(encoding="utf-8").strip()
                    if not transcript:
                        continue

                    vector_metadata = vector_collection.get(
                        where={"meeting_id": meeting_id},
                        include=["metadatas"],
                    ).get("metadatas") or []
                    task_ids = {
                        metadata.get("indexing_task_id")
                        for metadata in vector_metadata
                        if metadata.get("indexing_task_id")
                    }
                    task_id = None
                    if len(task_ids) == 1:
                        try:
                            task_id = UUID(next(iter(task_ids)))
                        except (TypeError, ValueError):
                            task_id = None

                    title = Path(original_name).stem.strip() or f"Meeting {meeting_id}"
                    now = datetime.now(timezone.utc)
                    indexed_at = None
                    chunk_count = None
                    if vector_metadata:
                        indexed_value = vector_metadata[0].get("indexed_at")
                        if isinstance(indexed_value, str) and indexed_value:
                            try:
                                indexed_at = datetime.fromisoformat(indexed_value)
                            except ValueError:
                                indexed_at = None
                        count_value = vector_metadata[0].get("chunk_count")
                        if isinstance(count_value, int) and count_value >= 0:
                            chunk_count = count_value

                    repository.restore(
                        MeetingResponse(
                            id=meeting_id,
                            title=title[:200],
                            transcript=transcript,
                            meeting_date=None,
                            created_at=now,
                            updated_at=now,
                            indexing_task_id=task_id or uuid4(),
                            indexing_status="ready" if task_id else "not_indexed",
                            status="ready" if task_id else "not_indexed",
                            file_name=original_name,
                            file_type=Path(original_name).suffix.lower(),
                            file_size=(
                                original_path.stat().st_size
                                if original_path.is_file()
                                else cleaned_path.stat().st_size
                            ),
                            uploaded_at=datetime.fromtimestamp(
                                (original_path if original_path.is_file() else cleaned_path).stat().st_mtime,
                                tz=timezone.utc,
                            ),
                            indexed_at=indexed_at,
                            chunk_count=chunk_count,
                            original_file_path=(
                                str(original_path)
                                if original_path.is_file()
                                else str(cleaned_path)
                            ),
                            cleaned_text_path=str(cleaned_path),
                            chroma_collection=CHROMA_COLLECTION_NAME,
                        )
                    )
            yield
        finally:
            if isinstance(repository, SqlServerMeetingRepository):
                repository.close()

    application = FastAPI(
        title=settings.app_name,
        description="Ask questions about meeting transcripts.",
        version=settings.app_version,
        lifespan=lifespan,
    )
    application.state.meeting_repository = repository
    application.include_router(api_router, prefix=settings.api_v1_prefix)
    static_directory = Path(__file__).parent.joinpath("static")
    frontend_directory = static_directory.joinpath("frontend")
    if frontend_directory.is_dir():
        application.mount(
            "/frontend",
            StaticFiles(directory=frontend_directory, html=True),
            name="frontend",
        )

    def render_frontend() -> HTMLResponse:
        index_path = frontend_directory.joinpath("index.html")
        if not index_path.is_file():
            return HTMLResponse(
                content="<h1>Frontend build is not available</h1>"
                "<p>Run npm run build in the frontend directory.</p>",
                status_code=503,
            )
        return HTMLResponse(content=index_path.read_text(encoding="utf-8"))

    @application.get("/", response_class=HTMLResponse, include_in_schema=False)
    async def home() -> HTMLResponse:
        return render_frontend()

    for frontend_route in (
        "/chat",
        "/meetings",
        "/collections",
        "/search",
        "/activity",
    ):
        application.add_api_route(
            frontend_route,
            render_frontend,
            methods=["GET"],
            response_class=HTMLResponse,
            include_in_schema=False,
        )

    @application.exception_handler(MeetingNotFoundError)
    async def meeting_not_found_handler(
        request: Request,
        exc: MeetingNotFoundError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=404,
            content={"detail": str(exc)},
        )

    return application


app = create_app()
