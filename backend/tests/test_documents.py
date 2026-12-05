import pymupdf
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.routes.documents import documents
from app.services import ai_service
from app.services.analysis import retrieve_relevant_chunks, split_into_chunks
from app.services.extraction import DocumentExtractionError, extract_text

client = TestClient(app)


def setup_function():
    documents.clear()


def _pdf_bytes(text: str) -> bytes:
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), text)
    data = pdf.tobytes()
    pdf.close()
    return data


def test_extract_txt_and_pdf_text():
    assert extract_text("nota.txt", b"\xef\xbb\xbfContenido").text == "Contenido"
    pdf = extract_text("nota.pdf", _pdf_bytes("Texto de prueba"))
    assert "Texto de prueba" in pdf.text
    assert pdf.page_count == 1


def test_reject_empty_and_scanned_pdf():
    with pytest.raises(DocumentExtractionError, match="vacío"):
        extract_text("vacio.txt", b" \n")

    pdf = pymupdf.open()
    pdf.new_page()
    scanned = pdf.tobytes()
    pdf.close()
    with pytest.raises(DocumentExtractionError, match="OCR"):
        extract_text("escaneado.pdf", scanned)

    with pytest.raises(DocumentExtractionError, match="vacío"):
        extract_text("nota.txt", b" \n\t")

    with pytest.raises(DocumentExtractionError, match="no coincide"):
        extract_text("nota.txt", _pdf_bytes("Texto PDF"))


def test_chunking_and_relevant_retrieval():
    text = ("Introducción al tema general. " * 500) + "\nLa organización ACME publicó resultados."
    chunks = split_into_chunks(text)
    assert len(chunks) > 1
    assert retrieve_relevant_chunks("¿Qué organización publicó resultados?", chunks)[0].endswith(
        "La organización ACME publicó resultados."
    )


def test_upload_rejects_bad_type_and_empty_file():
    unsupported = client.post(
        "/api/documents/upload",
        files={"file": ("malware.exe", b"data", "application/octet-stream")},
    )
    assert unsupported.status_code == 415
    assert unsupported.json()["error"]["code"] == "unsupported_media_type"

    empty = client.post(
        "/api/documents/upload",
        files={"file": ("vacio.txt", b"", "text/plain")},
    )
    assert empty.status_code == 422
    assert "vacío" in empty.json()["error"]["message"]


def test_upload_txt_and_size_limit(monkeypatch):
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("nota.txt", b"Contenido legible en UTF-8.", "text/plain")},
    )
    assert upload.status_code == 200
    assert "Contenido legible" in upload.json()["preview"]

    monkeypatch.setattr(get_settings(), "max_upload_bytes", 4)
    oversized = client.post(
        "/api/documents/upload",
        files={"file": ("grande.txt", b"demasiado grande", "text/plain")},
    )
    assert oversized.status_code == 413
    assert oversized.json()["error"]["code"] == "file_too_large"


def test_health_and_missing_groq_key(monkeypatch):
    assert client.get("/api/health").json() == {"status": "ok"}
    monkeypatch.setattr(get_settings(), "groq_api_key", "")
    with pytest.raises(ai_service.AIServiceError, match="GROQ_API_KEY"):
        ai_service.analyze_document(["Contenido del documento."])


def test_upload_pdf_analyze_ask_and_delete(monkeypatch):
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("informe.pdf", _pdf_bytes("La empresa ACME reportó 12 empleos en 2025."), "application/pdf")},
    )
    assert upload.status_code == 200
    document_id = upload.json()["document_id"]
    assert upload.json()["page_count"] == 1
    assert "ACME" in upload.json()["preview"]

    monkeypatch.setattr(
        ai_service,
        "analyze_document",
        lambda chunks: {
            "summary": "ACME reportó 12 empleos en 2025.",
            "key_ideas": ["Se reportaron 12 empleos."],
            "conclusions": [],
            "keywords": ["empleos"],
            "entities": ["ACME"],
            "dates": ["2025"],
            "facts": ["12 empleos"],
            "concepts": [],
        },
    )
    monkeypatch.setattr(
        ai_service,
        "answer_question",
        lambda question, context, history: "El documento indica 12 empleos.",
    )
    analysis = client.post(f"/api/documents/{document_id}/analyze")
    assert analysis.status_code == 200
    assert analysis.json()["analysis"]["keywords"] == ["empleos"]

    answer = client.post(
        f"/api/documents/{document_id}/ask",
        json={"question": "¿Cuántos empleos?"},
    )
    assert answer.status_code == 200
    assert "12" in answer.json()["answer"]

    deleted = client.delete(f"/api/documents/{document_id}")
    assert deleted.status_code == 204
    missing = client.post(f"/api/documents/{document_id}/ask", json={"question": "¿Qué dice?"})
    assert missing.status_code == 404


def test_ai_unavailable_is_reported(monkeypatch):
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("nota.txt", b"Contenido documental.", "text/plain")},
    )
    document_id = upload.json()["document_id"]

    def unavailable(chunks):
        raise ai_service.AIServiceError("Configura la API key.")

    monkeypatch.setattr(ai_service, "analyze_document", unavailable)
    response = client.post(f"/api/documents/{document_id}/analyze")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_unavailable"


def test_groq_rate_limit_error_is_preserved_in_api_response(monkeypatch):
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("nota.txt", b"Contenido documental.", "text/plain")},
    )
    document_id = upload.json()["document_id"]

    def rate_limited(chunks):
        raise ai_service.AIServiceError(
            "Límite de solicitudes de Groq alcanzado.",
            status_code=429,
            code="groq_rate_limited",
        )

    monkeypatch.setattr(ai_service, "analyze_document", rate_limited)
    response = client.post(f"/api/documents/{document_id}/analyze")
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "groq_rate_limited"
