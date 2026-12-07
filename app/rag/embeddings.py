import math

import requests
from langchain_core.embeddings import Embeddings

from app.config import Settings
from app.rag.errors import RAGConfigurationError, RAGProviderError


class CustomEmbeddings(Embeddings):
    def __init__(
        self,
        *,
        api_key: str,
        endpoint_url: str,
        dimensions: int,
    ) -> None:
        self._headers = {
            "Content-Type": "application/json",
            "X-API-KEY": api_key,
        }
        self._endpoint_url = endpoint_url
        self._dimensions = dimensions

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            try:
                response = requests.post(
                    self._endpoint_url,
                    headers=self._headers,
                    json={"texts": [text], "dimensions": self._dimensions},
                    timeout=(5, 60),
                )
            except requests.RequestException as error:
                raise RAGProviderError(
                    "Could not reach the embedding provider. Check "
                    "EMBEDDING_API_URL and network access."
                ) from error

            if response.status_code == 404:
                raise RAGProviderError(
                    "The embedding provider returned HTTP 404. Check that "
                    "EMBEDDING_API_URL matches the provider's documented endpoint."
                )
            try:
                response.raise_for_status()
            except requests.HTTPError as error:
                raise RAGProviderError(
                    f"The embedding provider rejected the request "
                    f"(HTTP {response.status_code}). Check its API key and request format."
                ) from error

            try:
                batch_vectors = response.json()
            except requests.exceptions.JSONDecodeError as error:
                raise RAGProviderError(
                    "The embedding provider returned invalid JSON."
                ) from error
            vectors.extend(self._validate_vectors(batch_vectors, 1))
        return vectors

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]

    def _validate_vectors(
        self,
        value: object,
        expected_count: int,
    ) -> list[list[float]]:
        if isinstance(value, dict):
            value = value.get("embeddings")
        if (
            expected_count == 1
            and isinstance(value, list)
            and len(value) == self._dimensions
            and all(
                not isinstance(item, bool)
                and isinstance(item, (int, float))
                and math.isfinite(item)
                for item in value
            )
        ):
            value = [value]
        if not isinstance(value, list) or len(value) != expected_count:
            raise RAGProviderError(
                "The embedding provider response must contain one vector per text."
            )

        vectors: list[list[float]] = []
        for vector in value:
            if (
                not isinstance(vector, list)
                or len(vector) != self._dimensions
                or any(
                    isinstance(item, bool)
                    or not isinstance(item, (int, float))
                    or not math.isfinite(item)
                    for item in vector
                )
            ):
                raise RAGProviderError(
                    "The embedding provider returned an invalid vector; expected "
                    f"{self._dimensions} finite numeric values."
                )
            vectors.append([float(item) for item in vector])
        return vectors


def _embedding_configuration(settings: Settings) -> tuple[str, str]:
    api_key = (
        settings.embedding_api_key.get_secret_value()
        if settings.embedding_api_key is not None
        else ""
    )
    endpoint_url = settings.embedding_api_url
    if not endpoint_url and settings.embedding_base_url:
        base_url = settings.embedding_base_url.rstrip("/")
        endpoint_url = (
            base_url
            if base_url.endswith("/embeddings")
            else f"{base_url}/embeddings"
        )
    if not api_key or not endpoint_url:
        raise RAGConfigurationError(
            "Set EMBEDDING_API_KEY and EMBEDDING_API_URL in .env."
        )
    return api_key, endpoint_url


def create_embeddings(settings: Settings) -> CustomEmbeddings:
    api_key, endpoint_url = _embedding_configuration(settings)
    return CustomEmbeddings(
        api_key=api_key,
        endpoint_url=endpoint_url,
        dimensions=settings.embedding_dimensions,
    )
