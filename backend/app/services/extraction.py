from dataclasses import dataclass
from pathlib import Path

import pymupdf


class DocumentExtractionError(ValueError):
    """Raised when a supported file cannot be converted into usable text."""


@dataclass(frozen=True)
class ExtractedDocument:
    text: str
    page_count: int | None


def extract_text(filename: str, content: bytes) -> ExtractedDocument:
    suffix = Path(filename).suffix.lower()
    if not content:
        raise DocumentExtractionError("El archivo está vacío.")

    if suffix == ".txt":
        if b"\x00" in content:
            raise DocumentExtractionError("El archivo TXT contiene datos no válidos.")
        if content.lstrip().startswith(b"%PDF-"):
            raise DocumentExtractionError(
                "La extensión TXT no coincide con el contenido PDF del archivo."
            )
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                text = content.decode("cp1252")
            except UnicodeDecodeError as exc:
                raise DocumentExtractionError(
                    "No se pudo leer el TXT. Guarda el archivo como UTF-8 e inténtalo de nuevo."
                ) from exc
        text = _clean_text(text)
        if not text:
            raise DocumentExtractionError("El archivo está vacío o no contiene texto procesable.")
        if sum(ord(character) < 32 and character not in "\n\r\t" for character in text) > len(text) * 0.01:
            raise DocumentExtractionError("El archivo TXT contiene datos no válidos.")
        return ExtractedDocument(text=text, page_count=None)

    if suffix == ".pdf":
        if not content.lstrip()[:1024].startswith(b"%PDF-"):
            raise DocumentExtractionError("El contenido no parece ser un PDF válido.")
        try:
            with pymupdf.open(stream=content, filetype="pdf") as pdf:
                text = "\n\n".join(page.get_text("text") for page in pdf)
                page_count = pdf.page_count
        except (pymupdf.FileDataError, RuntimeError, ValueError) as exc:
            raise DocumentExtractionError("No se pudo leer el archivo PDF.") from exc
        text = _clean_text(text)
        if not text:
            raise DocumentExtractionError(
                "El PDF no contiene texto extraíble. Puede ser un documento escaneado; "
                "esta versión no incluye OCR."
            )
        return ExtractedDocument(text=text, page_count=page_count)

    raise DocumentExtractionError("Formato no permitido. Selecciona un archivo PDF o TXT.")


def _clean_text(text: str) -> str:
    return "\n".join(line.rstrip() for line in text.replace("\x00", "").splitlines()).strip()
