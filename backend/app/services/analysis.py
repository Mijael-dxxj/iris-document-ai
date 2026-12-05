import re

from app.core.config import get_settings

CHUNK_SIZE = 9000
CHUNK_OVERLAP = 600


def split_into_chunks(text: str) -> list[str]:
    normalized = text.strip()
    if not normalized:
        return []
    chunks = []
    start = 0
    while start < len(normalized):
        end = min(start + CHUNK_SIZE, len(normalized))
        if end < len(normalized):
            boundary = normalized.rfind("\n", start + CHUNK_SIZE // 2, end)
            if boundary <= start:
                boundary = normalized.rfind(" ", start + CHUNK_SIZE // 2, end)
            if boundary > start:
                end = boundary
        chunks.append(normalized[start:end].strip())
        if end >= len(normalized):
            break
        start = max(end - CHUNK_OVERLAP, start + 1)
    if len(chunks) > get_settings().max_document_chunks:
        raise ValueError(
            "El documento es demasiado extenso para procesarlo de forma segura "
            f"(máximo {get_settings().max_document_chunks} fragmentos)."
        )
    return chunks


def retrieve_relevant_chunks(question: str, chunks: list[str], limit: int = 4) -> list[str]:
    terms = set(re.findall(r"\w+", question.lower(), flags=re.UNICODE))
    terms = {term for term in terms if len(term) > 2}
    if not terms:
        return chunks[:limit]
    ranked = []
    for index, chunk in enumerate(chunks):
        words = set(re.findall(r"\w+", chunk.lower(), flags=re.UNICODE))
        score = len(terms & words)
        if score:
            ranked.append((score, index, chunk))
    if not ranked:
        return chunks[: min(2, len(chunks))]
    ranked.sort(key=lambda item: (-item[0], item[1]))
    return [chunk for _, _, chunk in ranked[:limit]]
