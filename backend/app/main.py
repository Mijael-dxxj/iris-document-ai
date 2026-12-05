from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.routes.documents import router as documents_router

app = FastAPI(title="IRIS Document AI", version="1.0.0")
local_origins = [
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:5501",
    "http://127.0.0.1:5501",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*local_origins, *get_settings().cors_origins])),
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "validation_error",
                "message": "La solicitud contiene datos no válidos.",
            }
        },
    )


@app.exception_handler(404)
async def not_found_handler(request: Request, exc):
    detail = getattr(exc, "detail", "No se encontró el recurso solicitado.")
    return JSONResponse(
        status_code=404,
        content={"error": {"code": "not_found", "message": str(detail)}},
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    code = {
        400: "bad_request",
        404: "not_found",
        413: "file_too_large",
        415: "unsupported_media_type",
        422: "invalid_document",
        429: "ai_rate_limited",
        502: "ai_upstream_error",
        503: "ai_unavailable",
        504: "ai_timeout",
    }.get(exc.status_code, "request_error")
    if isinstance(exc.detail, dict):
        error = exc.detail
    else:
        error = {"code": code, "message": str(exc.detail)}
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": error},
        headers=exc.headers,
    )


@app.exception_handler(Exception)
async def internal_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"error": {"code": "internal_error", "message": "Ocurrió un error interno. Inténtalo de nuevo."}},
    )


app.include_router(documents_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
