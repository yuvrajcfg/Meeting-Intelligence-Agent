import unittest
from pathlib import Path
import tempfile
from uuid import uuid4
from unittest.mock import Mock, patch

from fastapi import BackgroundTasks

from app.config import Settings
from app.rag.retrieval import retrieve_documents
from app.rag.vector_store import create_chroma_client
from app.repositories.meeting_repository import InMemoryMeetingRepository
from app.schemas.meeting import MeetingCreate
from langchain_core.documents import Document
from app.indexing.background_tasks import (
    cleanup_meeting_vectors,
    start_meeting_index,
)
from app.indexing.status_tracking import get_meeting_index_status


class LocalIndexingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = Settings(_env_file=None)
        self.repository = InMemoryMeetingRepository()
        self.meeting = self.repository.create(
            MeetingCreate(title="Planning", transcript="Discuss launch."),
            uuid4(),
        )

    def test_indexing_sets_status_and_stores_chunks(self) -> None:
        with patch(
            "app.indexing.background_tasks.ingest_transcript",
            return_value=1,
        ) as index:
            result = start_meeting_index(
                self.repository,
                self.meeting,
                self.settings,
            )

        self.assertEqual(result.indexing_status, "ready")
        self.assertEqual(result.status, "ready")
        self.assertEqual(result.chunk_count, 1)
        self.assertIsNotNone(result.indexed_at)
        index.assert_called_once()

    def test_local_index_can_run_as_background_task(self) -> None:
        background_tasks = BackgroundTasks()

        def verify_processing_status(**_: object) -> int:
            self.assertEqual(
                self.repository.get(self.meeting.id).indexing_status,
                "processing",
            )
            return 1

        with patch(
            "app.indexing.background_tasks.ingest_transcript",
            side_effect=verify_processing_status,
        ) as index:
            result = start_meeting_index(
                self.repository,
                self.meeting,
                self.settings,
                background_tasks,
            )

            self.assertEqual(result.indexing_status, "pending")
            self.assertEqual(len(background_tasks.tasks), 1)
            task = background_tasks.tasks[0]
            task.func(*task.args, **task.kwargs)

        self.assertEqual(self.repository.get(self.meeting.id).indexing_status, "ready")
        index.assert_called_once()

    def test_local_index_failure_is_reported_in_meeting_status(self) -> None:
        with (
            patch(
                "app.indexing.background_tasks.ingest_transcript",
                side_effect=RuntimeError("provider unavailable"),
            ),
            self.assertLogs("app.indexing.background_tasks", level="ERROR"),
        ):
            result = start_meeting_index(
                self.repository,
                self.meeting,
                self.settings,
            )

        self.assertEqual(result.indexing_status, "failed")
        self.assertIn("RuntimeError", result.indexing_error or "")
        self.assertEqual(result.error_message, result.indexing_error)

    def test_local_vector_cleanup_is_synchronous(self) -> None:
        collection = Mock()
        client = Mock()
        client.get_or_create_collection.return_value = collection
        with patch(
            "app.indexing.background_tasks.create_chroma_client",
            return_value=client,
        ):
            task_id, error = cleanup_meeting_vectors(7, self.settings)

        self.assertIsNone(task_id)
        self.assertIsNone(error)
        collection.delete.assert_called_once_with(where={"meeting_id": 7})

    def test_status_uses_repository_state_without_external_broker(self) -> None:
        result = get_meeting_index_status(
            7,
            uuid4(),
            "pending",
            None,
        )

        self.assertEqual(result.status, "pending")

    def test_restored_meeting_keeps_vector_task_id_for_retrieval(self) -> None:
        restored_repository = InMemoryMeetingRepository()
        restored_record = self.meeting.model_copy(
            update={"id": 9, "indexing_status": "ready", "status": "ready"}
        )
        restored_repository.restore(restored_record)

        retrieved = retrieve_documents(
            question="launch",
            repository=restored_repository,
            settings=self.settings,
            documents=[
                Document(
                    page_content="Discuss launch.",
                    metadata={
                        "meeting_id": 9,
                        "indexing_task_id": str(self.meeting.indexing_task_id),
                    },
                )
            ],
        )

        self.assertEqual(len(retrieved), 1)
        next_record = restored_repository.create(
            MeetingCreate(title="Next", transcript="Another meeting."),
            uuid4(),
        )
        self.assertEqual(next_record.id, 10)

    def test_chroma_data_is_available_from_a_new_persistent_client(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            settings = Settings(
                _env_file=None,
                chroma_persist_directory=Path(temporary_directory),
            )
            client = create_chroma_client(settings)
            reopened_client = None
            try:
                collection = client.get_or_create_collection(
                    name="persistence-test",
                )
                collection.add(
                    ids=["transcript-chunk"],
                    embeddings=[[0.1, 0.2]],
                    documents=["Persisted transcript content."],
                )

                reopened_client = create_chroma_client(settings)
                reopened_collection = reopened_client.get_collection(
                    name="persistence-test",
                )
                documents = reopened_collection.get(
                    ids=["transcript-chunk"],
                )["documents"]
            finally:
                client.close()
                if reopened_client is not None:
                    reopened_client.close()

        self.assertEqual(
            documents,
            ["Persisted transcript content."],
        )


if __name__ == "__main__":
    unittest.main()
