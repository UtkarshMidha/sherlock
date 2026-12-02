from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.api.routes import ApiError, err_response, router
from app.config import settings
from app.db import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Sherlock API", lifespan=lifespan)


@app.middleware("http")
async def read_only_when_disabled(request: Request, call_next):
    """The public demo is switched off after the hackathon: nothing that can start a model call or change data."""
    if not settings.llm_enabled and request.method not in ("GET", "HEAD", "OPTIONS"):
        msg = "The live backend is switched off. Use the recorded replay."
        return JSONResponse({"error": {"code": "disabled", "message": msg}}, status_code=503)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)
app.include_router(router)


@app.exception_handler(ApiError)
async def api_error(_: Request, e: ApiError):
    return err_response(e)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, e: RequestValidationError):
    return JSONResponse({"error": {"code": "validation_error", "message": str(e.errors())[:500]}}, status_code=422)


@app.exception_handler(HTTPException)
async def http_error(_: Request, e: HTTPException):
    code = "not_found" if e.status_code == 404 else "validation_error"
    return JSONResponse({"error": {"code": code, "message": str(e.detail)}}, status_code=e.status_code)


@app.get("/")
def root():
    return {"service": "sherlock", "docs": "/docs", "health": "/api/health"}
