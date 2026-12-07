# Meeting Intelligence Agent

A FastAPI application that indexes meeting transcripts and answers questions with
retrieved evidence. It helps users find decisions, owners, deadlines, risks, and
other details without rereading long transcripts.

## Features

- Upload up to five `.txt`, `.md`, `.pdf`, `.docx`, or `.vtt` transcripts at once,
  with a 10 MB limit per file.
- Extract transcript text and split it into 500-token chunks with 75-token overlap.
- Create 736-dimensional embeddings through the configured embedding provider.
- Keep original uploaded files under `storage/transcripts/` and store/search vectors in
  persistent local ChromaDB using cosine similarity.
- Store file, upload, indexing, and storage-path metadata with each ChromaDB chunk.
- Stream indexing status changes to the browser over Server-Sent Events (SSE).
- Evaluate retrieval and generated citations with an offline question dataset.
- Retrieve the top four relevant chunks and answer with source citations such as `[S1]`.
- Return compact source metadata by default; return full chunk evidence when explicitly
  requested (for example, “show evidence”).
- Handle common greetings and thanks with an LLM response without transcript retrieval.
- Provide meeting CRUD, background indexing status, a browser chat, and API documentation.
- Use local persistent ChromaDB and background indexing by default, with remote ChromaDB
  available as an optional mode.

Main endpoints:

- `GET /api/v1/health`
- Meeting CRUD under `/api/v1/meetings`; upload one file at
  `POST /api/v1/meetings/upload` or a batch at
  `POST /api/v1/meetings/upload/batch`
- Reindex at `POST /api/v1/meetings/{meeting_id}/index`; status at
  `GET /api/v1/meetings/{meeting_id}/index-status`; live status events at
  `GET /api/v1/meetings/{meeting_id}/index-status/events`
- `POST /api/v1/chat` and `POST /api/v1/ask`

## Architecture

```text
Transcript
    → Loader
    → Chunking
    → Embeddings
    → Persistent ChromaDB
    → Retriever
    → LLM
    → Answer with citations
```

For a normal question, the application embeds the question, retrieves relevant chunks,
and sends those chunks—not the entire transcript—to the LLM. The LLM is instructed to
answer only from that context and cite its sources. Retrieval uses the top four chunks;
there is no fixed similarity cutoff.

## Technology Stack

- Python
- FastAPI and Uvicorn
- Pydantic and `pydantic-settings`
- LangChain and LangChain Core
- ChromaDB and LangChain Chroma
- Custom REST clients for the embedding and chat providers
- SQLAlchemy and pyodbc for the optional SQL Server repository
- `python-dotenv` for local environment configuration

## Project Structure

```text
app/
├── api/
│   ├── dependencies.py           # Shared FastAPI dependencies, including repository access
│   ├── router.py                 # Combines health, meeting, chat, and ask routers
│   └── routes/
│       ├── ask.py                # Simple question/answer API
│       ├── chat.py               # Chat API with optional history
│       ├── health.py             # Health endpoint
│       └── meetings.py           # CRUD, upload, reindex, and indexing-status endpoints
├── rag/
│   ├── answer_generation.py      # Prompt policy, history, and LLM answer generation
│   ├── answering.py              # Coordinates retrieval, generation, and response assembly
│   ├── chat_model.py              # Chat-provider adapter and model construction
│   ├── embeddings.py              # Embedding-provider adapter and construction
│   ├── errors.py                  # RAG provider and configuration errors
│   ├── metadata.py                # Transcript chunk metadata normalization
│   ├── rendering.py               # Chat source/context and ask-source formatting
│   ├── retrieval.py               # Vector search and indexing-state filtering
│   └── vector_store.py            # Chroma client and vector-store construction
├── indexing/
│   ├── background_tasks.py        # FastAPI background indexing and vector cleanup
│   ├── chunking.py                # Transcript chunk splitting
│   ├── ingestion.py               # Chunk metadata and Chroma ingestion
│   └── status_tracking.py         # PENDING/PROCESSING/READY/FAILED transitions
├── evaluation.py                 # Offline retrieval and citation metrics
├── repositories/
│   ├── protocols.py              # Meeting repository interface
│   ├── meeting_repository.py     # In-memory repository
│   └── sqlserver_meeting_repository.py # SQL Server repository
├── schemas/
│   ├── ask.py                    # Ask API request and response models
│   ├── chat.py                   # Chat, history, and source models
│   └── meeting.py                # Meeting CRUD and indexing-status models
├── services/
│   └── transcripts.py            # Upload validation, local original storage, and extraction
├── static/
│   └── index.html                # Browser chat and transcript-upload interface
├── config.py                     # Validated application and provider settings
├── exceptions.py                 # Application exceptions
└── main.py                       # FastAPI app, repository setup, and static chat routes
sql/
└── 001_meetings.sql              # SQL Server table, index, and stored procedures
evaluation/
└── dataset.example.json          # Example labeled retrieval/citation evaluation set
tests/
├── test_chat_provider.py         # Custom chat-provider and LCEL tests
├── test_embedding_provider.py    # Custom embedding-provider tests
├── test_local_indexing.py        # Background/local indexing tests
├── test_transcript_storage.py    # Original-upload storage and upload API tests
├── test_rag_indexing.py          # Chroma chunk metadata tests
├── test_indexing_status_events.py # SSE indexing lifecycle tests
├── test_evaluation.py            # Offline evaluation metric tests
├── test_rag_small_talk.py        # Small-talk routing tests
└── test_rag_sources.py           # Source metadata and evidence-response tests
.env.example                      # Safe configuration template
compose.yaml                      # Optional Chroma service
requirements.txt                  # Python dependencies
```

The meeting routes validate and persist meeting records through the repository. The
`app/indexing/` package handles chunking, ingestion, status tracking, and FastAPI background
execution. At question time, `rag/answering.py` coordinates retrieval, rendering, and
answer generation. API schemas and the static chat UI control how answers and citations
are returned and displayed.

## Indexing Flow

1. A transcript is uploaded through the chat page or `/api/v1/meetings/upload`.
   The batch endpoint `/api/v1/meetings/upload/batch` accepts up to five files per request,
   with the 10 MB upload limit applied separately to each file.
2. The loader extracts text and rejects unsupported, empty, or oversized files.
3. `RecursiveCharacterTextSplitter` creates 500-token chunks with a 75-token overlap,
   using `cl100k_base`.
4. The original uploaded file is saved with its supplied filename under
   `storage/transcripts/meeting_<id>/`, keeping uploads with duplicate names separate.
   The cleaned transcript is saved alongside it with `.cleaned.txt` appended to the
   original filename.
5. Local-mode indexing runs after the upload response is returned. Status moves from
   `pending` to `processing`, then to `ready` or `failed`; the browser receives changes
   over the meeting's SSE status endpoint.
6. The embedding client sends each chunk to the configured endpoint and validates the
   returned 736-value vector.
7. Chunks, vectors, and metadata (`meeting_id`, title/date, original filename/type/size,
   upload/index timestamps, status, chunk count, errors, file paths, and Chroma collection)
   are stored in the `meeting_transcripts` collection under `storage/chroma` by default.

The `app/indexing/` package separates chunk creation, Chroma ingestion, status tracking,
and FastAPI background execution.

The built-in indexer records meeting title, date, chunk index, and indexing task ID.
Speaker and timestamp are shown in citations only if those fields are present in document
metadata; the indexer does not currently extract them from transcript text.

## Query Flow

1. The user submits a question to `/api/v1/chat` or `/api/v1/ask`.
2. Common small-talk matches go directly to the LLM with a suggested reply.
3. Other questions are embedded and used to retrieve the top four transcript chunks.
4. Stale or unindexed documents are excluded; persisted Chroma metadata also allows
   indexed sources to remain queryable after the in-memory meeting repository resets.
   The remaining excerpts are added to the prompt as sources `[S1]`, `[S2]`, and so on.
5. The LLM generates a grounded answer with citations.
6. The response displays compact source metadata. Full chunk text is included only when
   the question explicitly requests evidence, such as “show supporting text”.

## Offline Evaluation

Create a JSON dataset with test questions and the IDs of chunks expected to answer each
question. Use [`evaluation/dataset.example.json`](./evaluation/dataset.example.json) as a
template. Chunk IDs have the form `meeting-<meeting_id>-chunk-<chunk_index>`. Run:

```powershell
python -m app.evaluation evaluation/dataset.json
```

The evaluator uses the configured embedding and chat providers and reports mean
precision@k, recall@k, MRR@k, hit rate@k, citation precision, and citation recall, along
with per-question results. This is an offline evaluation tool; it does not run as part of
transcript uploads.

## Environment Variables

Copy `.env.example` to `.env` if you do not already have a local configuration. `.env`
is ignored by Git; do not commit provider keys or connection strings.

| Variable | Purpose | Default |
|---|---|---|
| `APP_NAME` | FastAPI application name | `Meeting Intelligence Agent` |
| `APP_VERSION` | Application version | `0.1.0` |
| `API_V1_PREFIX` | Prefix for API routes | `/api/v1` |
| `DATABASE_BACKEND` | `memory` or `sqlserver` meeting repository | `memory` |
| `SQLSERVER_CONNECTION_STRING` | SQL Server connection; required for `sqlserver` | — |
| `LLM_API_KEY` | Chat provider key, sent as `X-API-KEY` | — |
| `LLM_BASE_URL` | Complete chat endpoint URL; sent unchanged | — |
| `LLM_MODEL` | Chat model identifier | `gpt-5-2-chat` |
| `LLM_TEMPERATURE` | Chat generation temperature | `0.0` |
| `LLM_TOP_P` | Chat sampling parameter | `0.9` |
| `LLM_MAX_TOKENS` | Maximum generated tokens | `1000` |
| `EMBEDDING_API_KEY` | Embedding provider key, sent as `X-API-KEY` | — |
| `EMBEDDING_API_URL` | Complete embeddings endpoint URL | — |
| `EMBEDDING_BASE_URL` | Legacy alternative; `/embeddings` is appended unless already present | — |
| `EMBEDDING_DIMENSIONS` | Expected and requested vector dimensions | `736` |
| `TRANSCRIPT_STORAGE_DIRECTORY` | Directory for original uploaded files | `storage/transcripts` |
| `CHROMA_PERSIST_DIRECTORY` | Local persistent ChromaDB directory | `storage/chroma` |
| `CHROMA_HOST` | Optional remote ChromaDB host; when set, use remote mode | — |
| `CHROMA_PORT` | Remote ChromaDB port | `8001` |

The chat provider request uses the complete `LLM_BASE_URL` and sends `model`, `messages`,
`temperature`, `top_p`, and `max_tokens`. The embedding request sends `texts` and
`dimensions`; no embedding model field is sent by the current adapter. Configure both
endpoints and keys according to your provider's documentation.

## Run Locally

Indexing runs in a FastAPI background task. A separate ChromaDB service is optional.
Uploaded originals and the ChromaDB database are stored locally; the configured
model-provider endpoints must be reachable.

### 1. Create a virtual environment and install dependencies

PowerShell:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Create `.env` from `.env.example` only if you do not already have one, then configure the
LLM, embedding provider, and Chroma settings.

### 2. Start FastAPI

```powershell
python -m uvicorn app.main:app --reload
```

Open the chat at <http://127.0.0.1:8000/chat>, API docs at
<http://127.0.0.1:8000/docs>, or health status at
<http://127.0.0.1:8000/api/v1/health>.

Local create, update, upload, and reindex requests return while indexing is pending; the
browser listens to SSE for status changes, and API clients can connect to the same event
endpoint. ChromaDB vectors and original
uploads survive application restarts. The default in-memory meeting repository still loses
meeting CRUD records when the FastAPI process stops; use `DATABASE_BACKEND=sqlserver` when
meeting records and status must also survive restarts. Existing remote ChromaDB deployments
can be selected by setting `CHROMA_HOST` and `CHROMA_PORT`.

### Optional: SQL Server

Run [`sql/001_meetings.sql`](./sql/001_meetings.sql) against the target database, set
`DATABASE_BACKEND=sqlserver`, and configure `SQLSERVER_CONNECTION_STRING`. The SQL Server
repository uses the stored procedures in that script.

Run the test suite with:

```powershell
python -m unittest discover -s tests -v
```

## Design Decisions

- **ChromaDB:** provides persistent vector storage and cosine-similarity search locally or
  as a remote service.
- **Embeddings:** represent text by semantic meaning, so a query can find relevant passages
  even when it uses different words from the transcript.
- **500-token chunks with 75-token overlap:** keep passages small enough for retrieval and
  model context while retaining a little context across chunk boundaries.
- **Retrieval before generation:** supplies a small set of transcript evidence to the LLM
  instead of sending the entire transcript, improving relevance and making citations
  traceable.

## Current Limitations

- The default in-memory meeting repository loses meeting CRUD records on restart, although
  local transcript files and ChromaDB vectors persist. The current embedding adapter sends
  one text per provider request. Local background indexing runs in the FastAPI process.
- Blob Storage and shared-drive ingestion are not implemented.
- Speaker and timestamp metadata are not currently extracted by the built-in indexer.
- PDF OCR is not supported; PDFs need extractable text.
- Chat history is sent by the browser for the current conversation but is not persisted.
- Grounding instructions and low temperature reduce unsupported answers but cannot guarantee
  that an LLM will never hallucinate.

## Future Enhancements

- Use SQL Server for durable meeting records and consider a dedicated task queue if
  distributed background processing is required.
- Add Blob Storage and shared-drive integrations.
- Add authentication and authorization.
- Extract speaker and timestamp metadata during transcript ingestion.

## Example Questions

- Who was assigned API integration?
- What deadlines were discussed?
- What decisions were made?
- What risks were identified?
- Summarize the meeting and cite the relevant sources.
- Show the supporting text for the API integration owner.
