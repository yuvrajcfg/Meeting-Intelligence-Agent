# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who need to retrieve information from meeting transcripts, prepare meeting
minutes or summaries, and ask questions about what was discussed.

## Product Purpose

Provide a central place to store meeting transcripts and make their information
easier to find after indexing. Success means users can retrieve the right meeting
and get concise, useful answers without rereading the full transcript.

## Positioning

The product brings meeting transcripts together and supports finding meetings by
name or ID, then asking questions about their contents. This is the intended
product experience; the current UI and API expose meeting listing/search and
meeting IDs, but search-by-ID and a meeting-specific chat filter are not verified
by the current implementation.

## Operating Context

Users upload or create meeting transcripts, wait for background indexing to
complete, then ask questions about indexed meetings. Supported upload formats
include TXT, MD, PDF, DOCX, and VTT. Questions can ask for decisions, owners,
deadlines, risks, or other transcript details. Users also expect to prepare
meeting minutes and summaries; the current interface provides grounded Q&A and
summary-style answers, but no separate minutes-generation workflow is present.

## Capabilities and Constraints

- The web application supports transcript upload, meeting records, background
  indexing, meeting listing, and chat or ask endpoints.
- Uploaded transcripts are limited to 10 MB and are indexed into chunks for
  retrieval.
- Answers are intended to be grounded in retrieved transcript evidence and
  include source citations.
- The default repository is in memory; local transcript files and ChromaDB data
  are stored locally. SQL Server and remote ChromaDB are optional configurations.
- Chat and embedding providers require separately configured endpoints and API
  keys.
- No confirmed privacy, retention, deployment, or regulatory requirements were
  provided.
- Search by meeting ID and a dedicated minutes-generation flow are product goals
  that are not confirmed as distinct implemented features.

## Brand Commitments

The product is named Meeting Intelligence Agent. No other binding brand, voice,
or visual identity requirements were provided.

## Evidence on Hand

- `README.md` documents the current architecture, supported transcript formats,
  endpoints, indexing behavior, and retrieval flow.
- The web interface and API schemas implement transcript upload, meeting
  listing, and chat.
- The answer-generation prompt requires answers to use retrieved meeting
  evidence and source citations.
- No testimonials, customer claims, or external product-performance evidence
  were provided; do not invent them.

## Product Principles

- Keep meeting transcripts together and easy to retrieve.
- Ground answers in indexed transcript evidence.
- Make source citations available so users can verify answers.
- Do not imply that unsupported details or dedicated workflows are implemented.
