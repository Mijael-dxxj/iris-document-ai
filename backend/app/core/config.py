import os
from functools import lru_cache
from urllib.parse import urlsplit

from dotenv import load_dotenv

load_dotenv()


@lru_cache
def get_settings():
    return Settings()


class Settings:
    def __init__(self):
        self.groq_api_key = os.getenv("GROQ_API_KEY", "").strip()
        self.groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
        self.max_upload_bytes = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
        self.max_document_chunks = int(os.getenv("MAX_DOCUMENT_CHUNKS", "40"))
        self.cors_origins = list(
            dict.fromkeys(self._parse_cors_origins(os.getenv("CORS_ORIGINS", "")))
        )

    @staticmethod
    def _parse_cors_origins(value):
        origins = []
        for item in value.split(","):
            origin = item.strip().rstrip("/")
            if not origin:
                continue
            parsed = urlsplit(origin)
            if (
                origin == "*"
                or parsed.scheme not in {"http", "https"}
                or not parsed.netloc
                or parsed.path
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError("CORS_ORIGINS debe contener orígenes HTTP/HTTPS explícitos, separados por comas.")
            origins.append(origin)
        return origins
