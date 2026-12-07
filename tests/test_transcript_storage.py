import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import get_meeting_repository
from app.api.routes.meetings import router as meetings_router
from app.config import Settings
from app.repositories.meeting_repository import InMemoryMeetingRepository
from app.services.transcripts import extract_transcript, store_original_transcript


class TranscriptStorageTests(unittest.TestCase):
    def test_vtt_extraction_keeps_cue_text_and_removes_markup(self) -> None:
        content = (
            "WEBVTT\n\n"
            "intro\n"
            "00:00:01,2 --> 00:00:03,450 align:start position:0%\n"
            "<v Alex>We&apos;re ready.</v>\n"
            "The meeting can begin.\n\n"
            "00:03 --> 00:04\n"
            "<i>Thanks!</i>\n"
        ).encode("utf-8")

        transcript = extract_transcript("meeting.vtt", content)

        self.assertEqual(
            transcript,
            "00:00:01,2 Alex: We're ready. The meeting can begin.\n"
            "00:03 Thanks!",
        )

    def test_vtt_extraction_supports_utf16_files(self) -> None:
        content = (
            "WEBVTT\n\n"
            "00:00:01.000 --> 00:00:02.000\n"
            "Bonjour.\n"
        ).encode("utf-16")

        self.assertEqual(
            extract_transcript("meeting.vtt", content),
            "00:00:01.000 Bonjour.",
        )

    def test_vtt_without_header_or_cue_timings_keeps_plain_caption_text(self) -> None:
        content = (
            "1\n"
            "00:00:01.000\n"
            "<i>Welcome</i> everyone &amp; thanks.\n"
            "Let's begin."
        ).encode("utf-8")

        self.assertEqual(
            extract_transcript("meeting.vtt", content),
            "Welcome everyone & thanks.\nLet's begin.",
        )

    def test_upload_api_keeps_original_file_and_returns_pending_status(self) -> None:
        repository = InMemoryMeetingRepository()
        application = FastAPI()
        application.include_router(meetings_router, prefix="/api/v1")
        application.dependency_overrides[get_meeting_repository] = lambda: repository

        with tempfile.TemporaryDirectory() as temporary_directory:
            settings = Settings(
                _env_file=None,
                transcript_storage_directory=Path(temporary_directory) / "transcripts",
            )
            original = b"Original meeting transcript.\r\n"
            with (
                patch("app.api.routes.meetings.get_settings", return_value=settings),
                patch(
                    "app.api.routes.meetings.start_meeting_index",
                    side_effect=lambda *args: repository.get(args[1].id),
                ),
            ):
                response = TestClient(application).post(
                    "/api/v1/meetings/upload",
                    files={"file": ("Team-Meeting.Final.TXT", original, "text/plain")},
                )

            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.json()["indexing_status"], "pending")
            self.assertEqual(response.json()["status"], "pending")
            self.assertEqual(response.json()["file_name"], "Team-Meeting.Final.TXT")
            self.assertEqual(response.json()["file_type"], ".txt")
            self.assertEqual(response.json()["file_size"], len(original))
            self.assertEqual(response.json()["chroma_collection"], "meeting_transcripts")
            stored_file = (
                Path(temporary_directory)
                / "transcripts"
                / "meeting_1"
                / "Team-Meeting.Final.TXT"
            )
            self.assertEqual(stored_file.read_bytes(), original)
            cleaned_file = stored_file.with_name(
                f"{stored_file.name}.cleaned.txt"
            )
            self.assertEqual(
                cleaned_file.read_text(encoding="utf-8"),
                "Original meeting transcript.",
            )
            self.assertEqual(response.json()["original_file_path"], str(stored_file))
            self.assertEqual(response.json()["cleaned_text_path"], str(cleaned_file))

    def test_batch_upload_creates_one_meeting_per_file(self) -> None:
        repository = InMemoryMeetingRepository()
        application = FastAPI()
        application.include_router(meetings_router, prefix="/api/v1")
        application.dependency_overrides[get_meeting_repository] = lambda: repository

        with tempfile.TemporaryDirectory() as temporary_directory:
            settings = Settings(
                _env_file=None,
                transcript_storage_directory=Path(temporary_directory) / "transcripts",
            )
            files = [
                ("files", ("Planning.txt", b"Planning transcript.", "text/plain")),
                ("files", ("Review.md", b"Review transcript.", "text/markdown")),
            ]
            with (
                patch("app.api.routes.meetings.get_settings", return_value=settings),
                patch(
                    "app.api.routes.meetings.start_meeting_index",
                    side_effect=lambda *args: repository.get(args[1].id),
                ) as start_index,
            ):
                response = TestClient(application).post(
                    "/api/v1/meetings/upload/batch",
                    files=files,
                )

            self.assertEqual(response.status_code, 201)
            meetings = response.json()
            self.assertEqual(len(meetings), 2)
            self.assertEqual(
                [meeting["file_name"] for meeting in meetings],
                ["Planning.txt", "Review.md"],
            )
            self.assertTrue(
                all(meeting["indexing_status"] == "pending" for meeting in meetings)
            )
            self.assertEqual(start_index.call_count, 2)
            for meeting in meetings:
                stored_file = Path(meeting["original_file_path"])
                self.assertTrue(stored_file.is_file())
                self.assertTrue(Path(meeting["cleaned_text_path"]).is_file())

    def test_batch_upload_rejects_more_than_five_files_before_creating_meetings(
        self,
    ) -> None:
        repository = InMemoryMeetingRepository()
        application = FastAPI()
        application.include_router(meetings_router, prefix="/api/v1")
        application.dependency_overrides[get_meeting_repository] = lambda: repository
        files = [
            ("files", (f"Meeting-{index}.txt", b"Transcript.", "text/plain"))
            for index in range(6)
        ]

        response = TestClient(application).post(
            "/api/v1/meetings/upload/batch",
            files=files,
        )

        self.assertEqual(response.status_code, 422)
        self.assertIn("no more than 5", response.json()["detail"])
        self.assertEqual(
            repository.list(search=None, offset=0, limit=100)[1],
            0,
        )

    def test_batch_upload_enforces_the_size_limit_for_each_file(self) -> None:
        repository = InMemoryMeetingRepository()
        application = FastAPI()
        application.include_router(meetings_router, prefix="/api/v1")
        application.dependency_overrides[get_meeting_repository] = lambda: repository
        files = [
            ("files", ("Small.txt", b"ok", "text/plain")),
            ("files", ("Too-Large.txt", b"12345", "text/plain")),
        ]

        with patch("app.api.routes.meetings.MAX_UPLOAD_BYTES", 4):
            response = TestClient(application).post(
                "/api/v1/meetings/upload/batch",
                files=files,
            )

        self.assertEqual(response.status_code, 413)
        self.assertIn("Too-Large.txt", response.json()["detail"])
        self.assertEqual(
            repository.list(search=None, offset=0, limit=100)[1],
            0,
        )

    def test_original_upload_bytes_are_saved_with_meeting_id_and_extension(self) -> None:
        content = b"\xef\xbb\xbfOriginal transcript bytes.\r\n"
        with tempfile.TemporaryDirectory() as temporary_directory:
            path = store_original_transcript(
                meeting_id=101,
                filename="meeting source.TXT",
                content=content,
                storage_directory=Path(temporary_directory),
            )

            self.assertEqual(path.name, "meeting source.TXT")
            self.assertEqual(path.parent.name, "meeting_101")
            self.assertEqual(path.read_bytes(), content)

    def test_unsupported_original_extension_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            with self.assertRaises(ValueError):
                store_original_transcript(
                    meeting_id=102,
                    filename="transcript.exe",
                    content=b"not a transcript",
                    storage_directory=Path(temporary_directory),
                )


if __name__ == "__main__":
    unittest.main()
