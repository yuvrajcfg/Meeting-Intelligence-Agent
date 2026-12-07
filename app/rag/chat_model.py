import requests

from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models import LLM
from pydantic import SecretStr

from app.config import Settings
from app.rag.errors import RAGConfigurationError, RAGProviderError


class CustomLLM(LLM):
    model: str
    endpoint_url: str
    api_key: SecretStr
    temperature: float = 0.0
    top_p: float = 0.9
    max_tokens: int = 1000

    @property
    def _llm_type(self) -> str:
        return "custom-llm"

    def _call(
        self,
        prompt: str,
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: object,
    ) -> str:
        del run_manager
        if kwargs:
            raise RAGProviderError(
                "The LLM provider adapter does not support per-request options."
            )
        payload: dict[str, object] = {
            "model": self.model,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": self.temperature,
            "top_p": self.top_p,
            "max_tokens": self.max_tokens,
        }
        if stop:
            payload["stop"] = stop

        try:
            response = requests.post(
                self.endpoint_url,
                headers={
                    "Content-Type": "application/json",
                    "X-API-KEY": self.api_key.get_secret_value(),
                },
                json=payload,
                timeout=(5, 60),
            )
        except requests.RequestException as error:
            raise RAGProviderError(
                "Could not reach the LLM provider. Check LLM_BASE_URL and network access."
            ) from error

        if response.status_code == 404:
            raise RAGProviderError(
                "The LLM provider returned HTTP 404. Check that LLM_BASE_URL is the "
                "complete endpoint URL supported by your account."
            )
        try:
            response.raise_for_status()
        except requests.HTTPError as error:
            raise RAGProviderError(
                f"The LLM provider rejected the request "
                f"(HTTP {response.status_code}). Check its API key and request format."
            ) from error

        try:
            data = response.json()
        except requests.exceptions.JSONDecodeError as error:
            raise RAGProviderError("The LLM provider returned invalid JSON.") from error
        if not isinstance(data, dict):
            raise RAGProviderError("The LLM provider response must be a JSON object.")

        choices = data.get("choices")
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            raise RAGProviderError(
                "The LLM provider response must contain a first choice."
            )
        message = choices[0].get("message")
        if not isinstance(message, dict) or not isinstance(message.get("content"), str):
            raise RAGProviderError(
                "The LLM provider response must contain message content."
            )
        return message["content"]


def _chat_configuration(settings: Settings) -> tuple[str, str, str]:
    api_key = (
        settings.llm_api_key.get_secret_value()
        if settings.llm_api_key is not None
        else ""
    )
    endpoint_url = settings.llm_base_url or ""
    model = settings.llm_model
    if not api_key or not endpoint_url or not model:
        raise RAGConfigurationError(
            "Set LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL in .env."
        )
    return api_key, endpoint_url, model


def create_chat_model(settings: Settings) -> CustomLLM:
    api_key, endpoint_url, model = _chat_configuration(settings)
    return CustomLLM(
        model=model,
        api_key=SecretStr(api_key),
        endpoint_url=endpoint_url,
        temperature=settings.llm_temperature,
        top_p=settings.llm_top_p,
        max_tokens=settings.llm_max_tokens,
    )
