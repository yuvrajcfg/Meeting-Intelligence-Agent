from langchain_core.documents import Document

from app.config import Settings
from app.rag.answer_generation import answer_small_talk, generate_answer
from app.rag.rendering import render_sources
from app.rag.retrieval import retrieve_documents
from app.repositories.protocols import MeetingRepository
from app.schemas.chat import ChatRequest, ChatResponse

NO_ANSWER = "I couldn't find that information in the indexed meeting transcripts."


def answer_question(
    *,
    request: ChatRequest,
    repository: MeetingRepository,
    settings: Settings,
    retrieved_documents: list[Document] | None = None,
) -> ChatResponse:
    small_talk_answer = answer_small_talk(request.question, settings)
    if small_talk_answer is not None:
        return ChatResponse(answer=small_talk_answer, sources=[])

    retrieved = retrieve_documents(
        question=request.question,
        repository=repository,
        settings=settings,
        documents=retrieved_documents,
    )
    if not retrieved:
        return ChatResponse(answer=NO_ANSWER, sources=[])

    sources, context = render_sources(request.question, retrieved)
    answer = generate_answer(
        request=request,
        context=context,
        settings=settings,
    )
    return ChatResponse(answer=answer, sources=sources)
