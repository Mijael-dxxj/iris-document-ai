import json
from types import SimpleNamespace

import httpx
import pytest
from groq import APIConnectionError, APITimeoutError, AuthenticationError, RateLimitError

from app.core.config import Settings, get_settings
from app.services import ai_service


MODEL_ID = "openai/gpt-oss-120b"


def test_model_is_loaded_from_environment_and_default(monkeypatch):
    monkeypatch.setenv("GROQ_MODEL", MODEL_ID)
    get_settings.cache_clear()
    try:
        assert get_settings().groq_model == MODEL_ID
    finally:
        get_settings.cache_clear()

    monkeypatch.delenv("GROQ_MODEL", raising=False)
    assert Settings().groq_model == MODEL_ID


def test_analysis_and_questions_use_same_configured_model(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "groq_api_key", "test-groq-key")
    monkeypatch.setattr(settings, "groq_model", MODEL_ID)
    requests = []
    analysis = {
        "summary": "Resumen del contenido.",
        "key_ideas": ["Idea principal"],
        "conclusions": [],
        "keywords": ["contenido"],
        "entities": [],
        "dates": [],
        "facts": [],
        "concepts": [],
    }

    class FakeCompletions:
        def create(self, **kwargs):
            requests.append(kwargs)
            content = json.dumps(analysis) if kwargs.get("response_format") else "Análisis del fragmento."
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
            )

    class FakeClient:
        def __init__(self):
            self.chat = SimpleNamespace(completions=FakeCompletions())

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

    def fake_groq(*, api_key):
        assert api_key == "test-groq-key"
        return FakeClient()

    monkeypatch.setattr(ai_service, "Groq", fake_groq)

    ai_service.analyze_document(["Primer fragmento.", "Segundo fragmento."])
    ai_service.answer_question("¿Qué dice?", "Contenido.", [])

    assert len(requests) == 4
    assert all(request["model"] == MODEL_ID for request in requests)
    assert requests[2]["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize(
    ("exception_type", "status_code", "error_code"),
    [
        (AuthenticationError, 502, "groq_authentication_failed"),
        (RateLimitError, 429, "groq_rate_limited"),
        (APITimeoutError, 504, "groq_timeout"),
        (APIConnectionError, 503, "groq_connection_error"),
    ],
)
def test_groq_errors_are_classified(exception_type, status_code, error_code):
    request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    if exception_type is AuthenticationError:
        error = AuthenticationError(
            "unauthorized",
            response=httpx.Response(401, request=request),
            body=None,
        )
    elif exception_type is RateLimitError:
        error = RateLimitError(
            "rate limited",
            response=httpx.Response(429, request=request),
            body=None,
        )
    else:
        error = exception_type(request=request)

    converted = ai_service._groq_error(error)
    assert converted.status_code == status_code
    assert converted.code == error_code

