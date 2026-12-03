import chromadb
from chromadb.api import ClientAPI
from langchain_chroma import Chroma

from app.config import Settings
from app.rag.embeddings import create_embeddings

CHROMA_COLLECTION_NAME = "meeting_transcripts"


def create_chroma_client(settings: Settings) -> ClientAPI:
    if settings.chroma_host:
        return chromadb.HttpClient(
            host=settings.chroma_host,
            port=settings.chroma_port,
        )
    return chromadb.PersistentClient(path=str(settings.chroma_persist_directory))


def create_vector_store(settings: Settings) -> Chroma:
    return Chroma(
        client=create_chroma_client(settings),
        collection_name=CHROMA_COLLECTION_NAME,
        embedding_function=create_embeddings(settings),
        collection_metadata={"hnsw:space": "cosine"},
    )
