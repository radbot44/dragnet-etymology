"""FastAPI entrypoint for the DRAgNEt Archival Retrieval Service."""

from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
import time
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from . import __version__
from .config import Settings, load_settings
from .http_client import RetrievalFetchError
from .image_ops import ImageProcessingError
from .models import (
    ExtractScanRegionRequest,
    ExtractScanRegionResponse,
    FetchArchivePageRequest,
    FetchArchivePageResponse,
    GetPageOcrRequest,
    GetPageOcrResponse,
    GetRetrievalStatusResponse,
    RequestSourceAccessRequest,
    RequestSourceAccessResponse,
    SearchArchiveRequest,
    SearchArchiveResponse,
    SearchOcrVariantsRequest,
    SearchOcrVariantsResponse,
)
from .security import SecurityViolationError, extract_bearer_or_header_token, verify_service_token
from .service import ArchivalRetrievalService


def configure_console_logging(level: str = "INFO", log_file: Optional[Path] = None) -> None:
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    if log_file is not None:
        log_file.parent.mkdir(parents=True, exist_ok=True)
        handlers.append(
            RotatingFileHandler(
                str(log_file),
                maxBytes=10 * 1024 * 1024,  # 10 MiB
                backupCount=3,
                encoding="utf-8",
            )
        )
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        handlers=handlers,
        force=True,
    )


def create_app(
    settings: Optional[Settings] = None,
    *,
    service: Optional[ArchivalRetrievalService] = None,
) -> FastAPI:
    cfg = settings or load_settings()
    configure_console_logging(cfg.log_level, log_file=cfg.cache_dir / "retrieval.log")
    logger = logging.getLogger("dragnet.retrieval.api")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if service is not None:
            app.state.service = service
        else:
            app.state.service = ArchivalRetrievalService(cfg)
        logger.info(
            "DRAgNEt Archival Retrieval Service v%s ready on %s:%d (cache=%s, providers=%s)",
            __version__,
            cfg.host,
            cfg.port,
            cfg.cache_dir,
            ",".join(sorted(app.state.service.providers.keys())),
        )
        try:
            yield
        finally:
            if service is None:
                await app.state.service.aclose()
            logger.info("DRAgNEt Archival Retrieval Service shut down cleanly.")

    app = FastAPI(
        title="DRAgNEt Archival Retrieval Service",
        version=__version__,
        description=(
            "Deterministic archival retrieval, bounded PDF page extraction, OCR variant search, "
            "and scan crop service for DRAgNEt (Deep Research Agent Network for Etymology)."
        ),
        lifespan=lifespan,
    )

    @app.middleware("http")
    async def access_log_middleware(request: Request, call_next):
        start = time.monotonic()
        resp = await call_next(request)
        ms = (time.monotonic() - start) * 1000.0
        logger.info("%s %s -> %d (%.1f ms)", request.method, request.url.path, resp.status_code, ms)
        return resp

    def require_auth(
        authorization: Optional[str] = Header(default=None),
        x_retrieval_token: Optional[str] = Header(default=None, alias="X-Retrieval-Token"),
    ) -> None:
        if not cfg.api_key:
            raise HTTPException(
                status_code=503,
                detail="Service misconfigured: RETRIEVAL_API_KEY is not set.",
            )
        token = extract_bearer_or_header_token(authorization, x_retrieval_token)
        if not verify_service_token(token, cfg.api_key):
            raise HTTPException(status_code=401, detail="Unauthorized: valid retrieval service token required.")

    def get_svc(request: Request) -> ArchivalRetrievalService:
        return request.app.state.service

    @app.exception_handler(SecurityViolationError)
    async def handle_security_error(_: Request, exc: SecurityViolationError):
        return JSONResponse(status_code=403, content={"error": str(exc), "access_status": "policy_blocked"})

    @app.exception_handler(RetrievalFetchError)
    async def handle_fetch_error(_: Request, exc: RetrievalFetchError):
        code = exc.status_code if exc.status_code in (403, 404, 413, 429, 502, 504) else 502
        return JSONResponse(status_code=code, content={"error": str(exc), "access_status": exc.access_status})

    @app.exception_handler(ImageProcessingError)
    async def handle_image_error(_: Request, exc: ImageProcessingError):
        return JSONResponse(status_code=400, content={"error": str(exc), "access_status": "invalid_media"})

    @app.exception_handler(ValueError)
    async def handle_value_error(_: Request, exc: ValueError):
        return JSONResponse(status_code=400, content={"error": str(exc)})

    @app.get("/health", tags=["health"])
    async def health(request: Request):
        svc: ArchivalRetrievalService = request.app.state.service
        return {
            "ok": True,
            "service": "dragnet-archival-retrieval",
            "version": __version__,
            "uptime_seconds": round(time.monotonic() - svc.started_at, 2),
        }

    @app.get("/v1/status", response_model=GetRetrievalStatusResponse, dependencies=[Depends(require_auth)])
    async def get_status(svc: ArchivalRetrievalService = Depends(get_svc)):
        return svc.get_retrieval_status()

    @app.post("/v1/search", response_model=SearchArchiveResponse, dependencies=[Depends(require_auth)])
    async def search_archive(req: SearchArchiveRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return await svc.search_archive(req)

    @app.post("/v1/pages/fetch", response_model=FetchArchivePageResponse, dependencies=[Depends(require_auth)])
    async def fetch_archive_page(req: FetchArchivePageRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return await svc.fetch_archive_page(req)

    @app.post("/v1/pages/ocr", response_model=GetPageOcrResponse, dependencies=[Depends(require_auth)])
    async def get_page_ocr(req: GetPageOcrRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return await svc.get_page_ocr(req)

    @app.post("/v1/ocr/search-variants", response_model=SearchOcrVariantsResponse, dependencies=[Depends(require_auth)])
    async def search_ocr_variants(req: SearchOcrVariantsRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return await svc.search_ocr_variants(req)

    @app.post("/v1/scans/extract-region", response_model=ExtractScanRegionResponse, dependencies=[Depends(require_auth)])
    async def extract_scan_region(req: ExtractScanRegionRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return await svc.extract_scan_region(req)

    @app.post("/v1/source-access-requests", response_model=RequestSourceAccessResponse, dependencies=[Depends(require_auth)])
    async def request_source_access(req: RequestSourceAccessRequest, svc: ArchivalRetrievalService = Depends(get_svc)):
        return svc.request_source_access(req)

    @app.get("/v1/source-access-requests", dependencies=[Depends(require_auth)])
    async def list_source_access_requests(svc: ArchivalRetrievalService = Depends(get_svc)):
        return {"requests": svc.storage.list_source_access_requests()}

    @app.get("/v1/artifacts/{artifact_id}", dependencies=[Depends(require_auth)])
    async def get_artifact(artifact_id: str, svc: ArchivalRetrievalService = Depends(get_svc)):
        res = svc.storage.read_artifact_bytes(artifact_id)
        if not res:
            raise HTTPException(status_code=404, detail=f"Artifact '{artifact_id}' not found.")
        raw_bytes, meta = res
        return Response(
            content=raw_bytes,
            media_type=meta["mime_type"],
            headers={
                "X-Content-SHA256": meta["content_sha256"],
                "Cache-Control": "private, max-age=3600",
            },
        )

    return app


app = create_app()
