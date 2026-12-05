from dataclasses import dataclass
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services import ai_service
from app.services.analysis import retrieve_relevant_chunks, split_into_chunks
from app.services.extraction import DocumentExtractionError, extract_text

router = APIRouter(prefix="/api/documents", tags=["documents"])


@dataclass
class StoredDocument:
    document_id: str
    filename: str
    text: str
    page_count: int | None
    chunks: list[str]
    analysis: dict | None = None


documents: dict[str, StoredDocument] = {}


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=1500)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)


@router.post("/upload")
async def upload_document(file: UploadFile = File(...)):
    filename = (file.filename or "").strip()
    if not filename:
        raise HTTPException(status_code=400, detail="El archivo no tiene un nombre válido.")
    if filename.rsplit(".", 1)[-1].lower() not in {"pdf", "txt"}:
        raise HTTPException(status_code=415, detail="Formato no permitido. Selecciona un PDF o TXT.")

    max_bytes = get_settings().max_upload_bytes
    content = await file.read(max_bytes + 1)
    await file.close()
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"El archivo supera el límite de {max_bytes // (1024 * 1024)} MB.",
        )
    try:
        extracted = extract_text(filename, content)
        chunks = split_into_chunks(extracted.text)
    except DocumentExtractionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc

    document_id = str(uuid4())
    document = StoredDocument(
        document_id=document_id,
        filename=filename,
        text=extracted.text,
        page_count=extracted.page_count,
        chunks=chunks,
    )
    documents[document_id] = document
    return {
        "document_id": document_id,
        "filename": filename,
        "size_bytes": len(content),
        "character_count": len(extracted.text),
        "page_count": extracted.page_count,
        "preview": extracted.text[:3000],
        "preview_truncated": len(extracted.text) > 3000,
    }


@router.post("/{document_id}/analyze")
def analyze(document_id: str):
    document = _get_document(document_id)
    try:
        result = ai_service.analyze_document(document.chunks)
    except ai_service.AIServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    document.analysis = result
    return {"document_id": document_id, "analysis": result}


@router.post("/{document_id}/ask")
def ask(document_id: str, request: AskRequest):
    document = _get_document(document_id)
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Escribe una pregunta antes de enviarla.")
    relevant = retrieve_relevant_chunks(question, document.chunks)
    context = "\n\n---\n\n".join(relevant)
    try:
        history = [message.model_dump() for message in request.history]
        answer = ai_service.answer_question(question, context, history)
    except ai_service.AIServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    return {"answer": answer}


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: str):
    _get_document(document_id)
    del documents[document_id]


def _get_document(document_id: str) -> StoredDocument:
    document = documents.get(document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="No se encontró el documento. Vuelve a cargarlo.")
    return document
