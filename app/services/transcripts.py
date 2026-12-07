import re
from html import unescape
from io import BytesIO
from pathlib import Path
from uuid import uuid4
from zipfile import BadZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from docx.table import Table
from docx.text.paragraph import Paragraph
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_UPLOAD_BYTES = 10_000_000
MAX_UPLOAD_FILES = 5
MAX_TRANSCRIPT_CHARACTERS = 1_000_000
SUPPORTED_TRANSCRIPT_FORMATS = {".txt", ".md", ".pdf", ".docx", ".vtt"}
_VTT_TIME = r"(?:\d{2,}:)?\d{2}:\d{2}(?:[.,]\d{1,3})?"
_VTT_TIMESTAMP = re.compile(
    rf"^\s*({_VTT_TIME})\s+-->\s*{_VTT_TIME}(?:\s+.*)?\s*$"
)
_VTT_STANDALONE_TIME = re.compile(rf"^\s*{_VTT_TIME}\s*$")


class TranscriptExtractionError(ValueError):
    pass


class UnsupportedTranscriptFormatError(TranscriptExtractionError):
    pass


def _clean_vtt_caption(text: str) -> str:
    text = re.sub(
        r"<v(?:\.[^ >]+)?\s+([^>]+)>",
        r"\1: ",
        text,
        flags=re.IGNORECASE,
    )
    return unescape(re.sub(r"<[^>]+>", "", text)).strip()


def _extract_vtt_fallback(lines: list[str]) -> str:
    text: list[str] = []
    line_index = 0

    while line_index < len(lines):
        line = lines[line_index].strip()
        if not line:
            line_index += 1
            continue
        if line.startswith(("NOTE", "STYLE", "REGION")):
            line_index += 1
            while line_index < len(lines) and lines[line_index].strip():
                line_index += 1
            continue
        if (
            line.startswith("WEBVTT")
            or line.startswith(("Kind:", "Language:"))
            or line.isdigit()
            or "-->" in line
            or _VTT_STANDALONE_TIME.match(line)
        ):
            line_index += 1
            continue

        caption = _clean_vtt_caption(line)
        if caption:
            text.append(caption)
        line_index += 1

    return "\n".join(text)


def _extract_vtt(content: str) -> str:
    lines = content.lstrip("\ufeff").splitlines()
    cues: list[str] = []
    line_index = 0

    while line_index < len(lines):
        line = lines[line_index].strip()
        if not line or line == "WEBVTT":
            line_index += 1
            continue
        if line.startswith(("NOTE", "STYLE", "REGION")):
            line_index += 1
            while line_index < len(lines) and lines[line_index].strip():
                line_index += 1
            continue

        match = _VTT_TIMESTAMP.match(line)
        if match is None:
            line_index += 1
            continue

        line_index += 1
        cue_lines: list[str] = []
        while line_index < len(lines) and lines[line_index].strip():
            cue_lines.append(lines[line_index].strip())
            line_index += 1
        cue_text = " ".join(cue_lines)
        cue_text = _clean_vtt_caption(cue_text)
        if cue_text:
            cues.append(f"{match.group(1)} {cue_text}")

    return "\n".join(cues) if cues else _extract_vtt_fallback(lines)


def _extract_pdf(content: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(content))
    except PdfReadError as error:
        raise TranscriptExtractionError("The PDF file could not be read.") from error
    if reader.is_encrypted:
        raise TranscriptExtractionError("Password-protected PDFs are not supported.")
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def _extract_docx(content: bytes) -> str:
    try:
        document = Document(BytesIO(content))
    except (BadZipFile, PackageNotFoundError) as error:
        raise TranscriptExtractionError("The DOCX file could not be read.") from error
    parts: list[str] = []
    for block in document.iter_inner_content():
        if isinstance(block, Paragraph) and block.text:
            parts.append(block.text)
        elif isinstance(block, Table):
            parts.extend(
                " | ".join(cell.text for cell in row.cells)
                for row in block.rows
            )
    return "\n".join(parts)


def extract_transcript(filename: str, content: bytes) -> str:
    extension = Path(filename).suffix.lower()
    if extension not in SUPPORTED_TRANSCRIPT_FORMATS:
        supported = ", ".join(sorted(SUPPORTED_TRANSCRIPT_FORMATS))
        raise UnsupportedTranscriptFormatError(
            f"Unsupported file format. Upload one of: {supported}."
        )

    try:
        if extension in {".txt", ".md"}:
            transcript = content.decode("utf-8-sig")
        elif extension == ".vtt":
            encoding = (
                "utf-16"
                if content.startswith((b"\xff\xfe", b"\xfe\xff"))
                else "utf-8-sig"
            )
            transcript = _extract_vtt(content.decode(encoding))
        elif extension == ".pdf":
            transcript = _extract_pdf(content)
        else:
            transcript = _extract_docx(content)
    except UnicodeDecodeError as error:
        raise TranscriptExtractionError(
            "VTT files must use UTF-8 or BOM-marked UTF-16 encoding."
            if extension == ".vtt"
            else "Text transcript files must use UTF-8 encoding."
        ) from error

    transcript = transcript.strip()
    if not transcript:
        raise TranscriptExtractionError(
            "No extractable transcript text was found in the file."
        )
    if len(transcript) > MAX_TRANSCRIPT_CHARACTERS:
        raise TranscriptExtractionError(
            "Extracted transcript text exceeds the 1,000,000-character limit."
        )
    return transcript


def store_original_transcript(
    *,
    meeting_id: int,
    filename: str,
    content: bytes,
    storage_directory: Path,
) -> Path:
    original_name = Path(filename).name
    extension = Path(original_name).suffix.lower()
    if extension not in SUPPORTED_TRANSCRIPT_FORMATS:
        raise UnsupportedTranscriptFormatError(
            "The original transcript has an unsupported file format."
        )
    meeting_directory = storage_directory / f"meeting_{meeting_id}"
    meeting_directory.mkdir(parents=True, exist_ok=True)
    destination = meeting_directory / original_name
    temporary_path = meeting_directory / f".{destination.name}.{uuid4().hex}.tmp"
    try:
        temporary_path.write_bytes(content)
        temporary_path.replace(destination)
    except OSError:
        temporary_path.unlink(missing_ok=True)
        raise
    return destination


def store_cleaned_transcript(
    *,
    original_file_path: Path,
    transcript: str,
) -> Path:
    destination = original_file_path.with_name(
        f"{original_file_path.name}.cleaned.txt"
    )
    temporary_path = destination.with_name(f".{destination.name}.{uuid4().hex}.tmp")
    try:
        temporary_path.write_text(transcript, encoding="utf-8")
        temporary_path.replace(destination)
    except OSError:
        temporary_path.unlink(missing_ok=True)
        raise
    return destination
