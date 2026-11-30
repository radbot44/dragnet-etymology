"""Core orchestration service for the DRAgNEt Archival Retrieval Service."""

from __future__ import annotations

import asyncio
import base64
import logging
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

from . import __version__
from .config import Settings
from .http_client import RetrievalFetchError, SafeArchiveHttpClient
from .image_ops import ImageProcessingError, crop_image_region, normalize_raster_image, render_bounded_pdf_page
from .models import (
    ExtractScanRegionRequest,
    ExtractScanRegionResponse,
    FetchArchivePageRequest,
    FetchArchivePageResponse,
    GetPageOcrRequest,
    GetPageOcrResponse,
    GetRetrievalStatusResponse,
    OcrDiagnostics,
    ProviderStatus,
    RequestSourceAccessRequest,
    RequestSourceAccessResponse,
    RetrievalJobSummary,
    SearchArchiveRequest,
    SearchArchiveResponse,
    SearchOcrVariantsRequest,
    SearchOcrVariantsResponse,
    ProviderSearchSummary,
)
from .ocr_engine import (
    build_variant_set,
    compile_dirty_ocr_regex,
    consonant_skeleton,
    resolve_tesseract_binary,
    run_local_tesseract_ocr,
    search_ocr_text_for_variants,
)
from .providers import build_provider_registry
from .rate_limit import RequestCoordinator
from .security import SecurityViolationError, get_provider_allowed_hosts_display
from .storage import RetrievalStorage

logger = logging.getLogger("dragnet.retrieval.service")


class ArchivalRetrievalService:
    """Deterministic archival retrieval, caching, OCR, and scan-crop engine."""

    def __init__(
        self,
        settings: Settings,
        *,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        resolve_dns: bool = True,
    ) -> None:
        self.settings = settings
        self.started_at = time.monotonic()
        self.storage = RetrievalStorage(
            db_path=settings.db_path,
            artifacts_dir=settings.artifacts_dir,
            max_cache_bytes=settings.max_cache_bytes,
        )
        self.coordinator = RequestCoordinator(
            provider_configs=settings.provider_rate_limits,
            max_concurrent_requests=settings.max_concurrent_requests,
            max_concurrent_pdf_jobs=settings.max_concurrent_pdf_jobs,
        )
        self.http = SafeArchiveHttpClient(
            settings=settings,
            coordinator=self.coordinator,
            transport=transport,
            resolve_dns=resolve_dns,
        )
        self.providers = build_provider_registry(settings.enabled_providers)

    async def aclose(self) -> None:
        await self.http.aclose()
        self.storage.close()

    def _get_provider(self, provider_id: str):
        prov = self.providers.get(provider_id)
        if not prov:
            raise ValueError(
                f"Provider '{provider_id}' is not enabled. Enabled providers: {sorted(self.providers.keys())}."
            )
        return prov

    def _encode_inline_image(self, data: bytes, include_b64: bool) -> Tuple[Optional[str], Optional[str]]:
        if not include_b64:
            return None, "omitted_by_request"
        if len(data) > self.settings.max_inline_image_bytes:
            return (
                None,
                f"Image ({len(data)} bytes) exceeds inline limit ({self.settings.max_inline_image_bytes} bytes); "
                "fetch via artifact_path_url or request a smaller max_dimension / crop via extract_scan_region.",
            )
        return base64.b64encode(data).decode("ascii"), None

    # ------------------------------------------------------------------
    # 1. search_archive
    # ------------------------------------------------------------------

    async def search_archive(self, req: SearchArchiveRequest) -> SearchArchiveResponse:
        target_providers = [req.provider] if req.provider else list(self.providers.keys())
        job_id = self.storage.record_job_start(
            "search_archive",
            provider=req.provider or "all",
            detail=f"query={req.query[:120]}",
        )
        summaries: List[ProviderSearchSummary] = []
        combined_results = []

        async def _search_one(pid: str):
            prov = self._get_provider(pid)
            try:
                items, total = await prov.search(self.http, req)
                return (
                    ProviderSearchSummary(
                        provider=pid,
                        ok=True,
                        total_hits=total,
                        returned_count=len(items),
                        access_status="accessible",
                    ),
                    items,
                )
            except RetrievalFetchError as exc:
                logger.warning("Search failed for provider=%s: %s", pid, exc)
                return (
                    ProviderSearchSummary(
                        provider=pid,
                        ok=False,
                        returned_count=0,
                        error=str(exc),
                        access_status=exc.access_status,
                    ),
                    [],
                )
            except (SecurityViolationError, ValueError) as exc:
                logger.warning("Search rejected for provider=%s: %s", pid, exc)
                return (
                    ProviderSearchSummary(
                        provider=pid,
                        ok=False,
                        returned_count=0,
                        error=str(exc),
                        access_status="policy_blocked",
                    ),
                    [],
                )

        outcomes = await asyncio.gather(*[_search_one(pid) for pid in target_providers])
        for summary, items in outcomes:
            summaries.append(summary)
            combined_results.extend(items)

        any_ok = any(s.ok for s in summaries)
        self.storage.record_job_finish(
            job_id,
            "completed" if any_ok else "degraded",
            detail=f"results={len(combined_results)}",
        )
        return SearchArchiveResponse(
            query=req.query,
            date_start=req.date_start,
            date_end=req.date_end,
            provider_summaries=summaries,
            results=combined_results,
        )

    # ------------------------------------------------------------------
    # 2. fetch_archive_page
    # ------------------------------------------------------------------

    async def fetch_archive_page(self, req: FetchArchivePageRequest) -> FetchArchivePageResponse:
        prov = self._get_provider(req.provider)
        job_id = self.storage.record_job_start(
            "fetch_archive_page",
            provider=req.provider,
            detail=f"item={req.item_id[:120]} p={req.page_number}",
        )

        cache_key = self.storage.compute_cache_key(
            "page_image",
            req.provider,
            req.item_id,
            req.source_url or "",
            req.page_number,
            req.image_format,
            req.max_dimension,
            req.pdf_dpi,
        )
        cached_meta = self.storage.get_artifact_by_cache_key(cache_key)
        if cached_meta:
            raw_tuple = self.storage.read_artifact_bytes(cached_meta["artifact_id"])
            if raw_tuple:
                img_bytes, meta = raw_tuple
                b64, omit_reason = self._encode_inline_image(img_bytes, req.include_image_base64)
                existing_ocr = self.storage.get_ocr_for_artifact(meta["artifact_id"])
                self.storage.record_job_finish(job_id, "completed", detail=f"cache_hit artifact={meta['artifact_id']}")
                return FetchArchivePageResponse(
                    artifact_id=meta["artifact_id"],
                    cached=True,
                    provenance=meta["provenance"],
                    width=meta["width"],
                    height=meta["height"],
                    native_width=meta.get("native_width") or meta["width"],
                    native_height=meta.get("native_height") or meta["height"],
                    native_resolution_preserved=bool(meta.get("native_artifact_id")),
                    total_pages=meta["total_pages"],
                    extracted_from_pdf=meta["extracted_from_pdf"],
                    artifact_path_url=f"/v1/artifacts/{meta['artifact_id']}",
                    image_mime_type=meta["mime_type"],
                    image_base64=b64,
                    image_inline_omitted_reason=omit_reason,
                    ocr_available=existing_ocr is not None,
                    ocr_text_preview=(existing_ocr["text_content"][:400] if existing_ocr else None),
                    access_status="accessible",
                )

        try:
            payload = await prov.fetch_page(
                self.http,
                item_id=req.item_id,
                page_number=req.page_number,
                source_url=req.source_url,
            )

            if payload.is_pdf:
                async with self.coordinator.acquire_pdf_slot():
                    rendered = await asyncio.wait_for(
                        asyncio.to_thread(
                            render_bounded_pdf_page,
                            payload.raw_bytes,
                            page_number=req.page_number,
                            dpi=req.pdf_dpi,
                            max_dimension=req.max_dimension,
                            image_format=req.image_format,
                        ),
                        timeout=self.settings.processing_timeout_seconds,
                    )
            else:
                rendered = await asyncio.wait_for(
                    asyncio.to_thread(
                        normalize_raster_image,
                        payload.raw_bytes,
                        max_dimension=req.max_dimension,
                        image_format=req.image_format,
                    ),
                    timeout=self.settings.processing_timeout_seconds,
                )

            # Preserve native high-resolution master separately when source exceeds preview max_dimension
            native_artifact_id: Optional[str] = None
            if rendered.native_bytes and rendered.native_mime_type:
                native_cache_key = self.storage.compute_cache_key(
                    "native_image",
                    req.provider,
                    req.item_id,
                    req.source_url or "",
                    req.page_number,
                )
                existing_native = self.storage.get_artifact_by_cache_key(native_cache_key)
                if existing_native:
                    native_artifact_id = existing_native["artifact_id"]
                else:
                    saved_native = self.storage.put_artifact(
                        cache_key=native_cache_key,
                        kind="native_image",
                        provider=req.provider,
                        item_id=req.item_id,
                        page_number=req.page_number,
                        mime_type=rendered.native_mime_type,
                        data=rendered.native_bytes,
                        provenance=payload.provenance,
                        width=rendered.native_width,
                        height=rendered.native_height,
                        native_width=rendered.native_width,
                        native_height=rendered.native_height,
                        total_pages=rendered.total_pages or payload.total_pages,
                        extracted_from_pdf=payload.is_pdf,
                    )
                    native_artifact_id = saved_native["artifact_id"]

            saved = self.storage.put_artifact(
                cache_key=cache_key,
                kind="page_image",
                provider=req.provider,
                item_id=req.item_id,
                page_number=req.page_number,
                mime_type=rendered.mime_type,
                data=rendered.image_bytes,
                provenance=payload.provenance,
                width=rendered.width,
                height=rendered.height,
                native_width=rendered.native_width,
                native_height=rendered.native_height,
                native_artifact_id=native_artifact_id,
                total_pages=rendered.total_pages or payload.total_pages,
                extracted_from_pdf=payload.is_pdf,
            )

            ocr_text = payload.ocr_text or rendered.extracted_pdf_text
            if ocr_text and ocr_text.strip():
                self.storage.save_ocr_document(
                    artifact_id=saved["artifact_id"],
                    provider=req.provider,
                    item_id=req.item_id,
                    page_number=req.page_number,
                    ocr_source="archive_ocr" if payload.ocr_text else "pdf_text_layer",
                    provenance=saved["provenance"],
                    text_content=ocr_text,
                )

            b64, omit_reason = self._encode_inline_image(rendered.image_bytes, req.include_image_base64)
            self.storage.record_job_finish(job_id, "completed", detail=f"artifact={saved['artifact_id']}")
            return FetchArchivePageResponse(
                artifact_id=saved["artifact_id"],
                cached=False,
                provenance=saved["provenance"],
                width=rendered.width,
                height=rendered.height,
                native_width=rendered.native_width,
                native_height=rendered.native_height,
                native_resolution_preserved=native_artifact_id is not None,
                total_pages=saved["total_pages"],
                extracted_from_pdf=payload.is_pdf,
                artifact_path_url=f"/v1/artifacts/{saved['artifact_id']}",
                image_mime_type=rendered.mime_type,
                image_base64=b64,
                image_inline_omitted_reason=omit_reason,
                ocr_available=bool(ocr_text and ocr_text.strip()),
                ocr_text_preview=(ocr_text[:400] if ocr_text else None),
                access_status="accessible",
                warning=payload.warning,
            )
        except Exception as exc:
            self.storage.record_job_finish(job_id, "failed", detail=str(exc)[:240])
            raise

    # ------------------------------------------------------------------
    # 3. get_page_ocr
    # ------------------------------------------------------------------

    async def get_page_ocr(self, req: GetPageOcrRequest) -> GetPageOcrResponse:
        job_id = self.storage.record_job_start(
            "get_page_ocr",
            provider=req.provider,
            detail=f"artifact={req.artifact_id or ''} item={req.item_id or ''}",
        )
        try:
            artifact_meta: Optional[Dict[str, Any]] = None
            artifact_bytes: Optional[bytes] = None
            used_native_resolution = False

            if req.artifact_id:
                if req.force_retry:
                    self.storage.delete_ocr_for_artifact(req.artifact_id)
                elif req.prefer_existing_ocr:
                    existing = self.storage.get_ocr_for_artifact(req.artifact_id)
                    if existing and existing.get("char_count", 0) > 0:
                        text = existing["text_content"]
                        truncated = len(text) > req.max_chars
                        self.storage.record_job_finish(job_id, "completed", detail=f"cache_hit ocr={existing['ocr_id']}")
                        return GetPageOcrResponse(
                            artifact_id=req.artifact_id,
                            ocr_id=existing["ocr_id"],
                            ocr_source=existing["ocr_source"],
                            provenance=existing["provenance"],
                            text=text[: req.max_chars],
                            truncated=truncated,
                            char_count=len(text),
                            word_count=existing["word_count"],
                            indexed_in_fts=True,
                            cached=True,
                        )

                tup = self.storage.read_artifact_bytes(req.artifact_id)
                if not tup:
                    raise ValueError(f"Unknown artifact_id '{req.artifact_id}'.")
                artifact_bytes, artifact_meta = tup
                # Prefer cached native high-resolution master for local OCR if available
                native_id = artifact_meta.get("native_artifact_id")
                if native_id:
                    native_tup = self.storage.read_artifact_bytes(native_id)
                    if native_tup:
                        artifact_bytes = native_tup[0]
                        used_native_resolution = True

            provider_id = req.provider or (artifact_meta["provider"] if artifact_meta else None)
            item_id = req.item_id or (artifact_meta["item_id"] if artifact_meta else None)
            page_num = req.page_number if req.item_id else (artifact_meta["page_number"] if artifact_meta else req.page_number)
            if not provider_id or not item_id:
                raise ValueError("Provide either artifact_id or both provider and item_id.")

            prov = self._get_provider(provider_id)
            text: Optional[str] = None
            ocr_source = "unavailable"
            provenance = artifact_meta["provenance"] if artifact_meta else None
            diag = OcrDiagnostics(used_native_resolution=used_native_resolution)

            if req.prefer_existing_ocr:
                try:
                    archive_text, fetched_prov = await prov.fetch_ocr_text(
                        self.http,
                        item_id=item_id,
                        page_number=page_num or 1,
                        source_url=req.source_url,
                    )
                    provenance = provenance or fetched_prov
                    if archive_text and archive_text.strip():
                        text = archive_text
                        ocr_source = "archive_ocr"
                except Exception as exc:
                    diag.archive_ocr_error = str(exc)[:300]
                    logger.warning("Archive OCR fetch failed for %s/%s: %s", provider_id, item_id, exc)
                    if provenance is None:
                        raise

            if not text and req.run_local_ocr_fallback and artifact_bytes is not None:
                ocr_timeout = max(self.settings.processing_timeout_seconds, 60.0)
                tess_res = await asyncio.wait_for(
                    asyncio.to_thread(
                        run_local_tesseract_ocr,
                        artifact_bytes,
                        configured_path=self.settings.tesseract_cmd,
                        timeout_seconds=ocr_timeout,
                        ocr_mode=req.ocr_mode,
                        tesseract_psm=req.tesseract_psm,
                        preprocess=req.preprocess,
                    ),
                    timeout=ocr_timeout + 5.0,
                )
                diag.tesseract_invoked = tess_res.invoked
                diag.tesseract_exit_code = tess_res.exit_code
                diag.tesseract_stderr = tess_res.stderr
                diag.psm_used = tess_res.psm_used
                diag.ocr_mode_used = tess_res.ocr_mode_used
                diag.columns_segmented = tess_res.columns_segmented
                diag.preprocessing_applied = tess_res.preprocessing_applied
                diag.source_image_width = tess_res.source_image_width
                diag.source_image_height = tess_res.source_image_height
                diag.failure_reason = tess_res.failure_reason
                if tess_res.text and tess_res.text.strip():
                    text = tess_res.text
                    ocr_source = "local_tesseract"

            assert provenance is not None
            final_text = text or ""
            # Never cache or index empty / failed OCR results
            ocr_id = self.storage.save_ocr_document(
                artifact_id=req.artifact_id,
                provider=provider_id,
                item_id=item_id,
                page_number=page_num,
                ocr_source=ocr_source,
                provenance=provenance,
                text_content=final_text,
            )
            truncated = len(final_text) > req.max_chars
            indexed = ocr_id is not None
            job_status = "completed" if indexed else "failed"
            self.storage.record_job_finish(
                job_id,
                job_status,
                detail=f"source={ocr_source} chars={len(final_text)}" + (f" err={diag.failure_reason[:120]}" if diag.failure_reason else ""),
            )
            return GetPageOcrResponse(
                artifact_id=req.artifact_id,
                ocr_id=ocr_id,
                ocr_source=ocr_source,  # type: ignore[arg-type]
                provenance=provenance,
                text=final_text[: req.max_chars],
                truncated=truncated,
                char_count=len(final_text),
                word_count=len(final_text.split()),
                indexed_in_fts=indexed,
                cached=False,
                diagnostics=diag,
            )
        except Exception as exc:
            self.storage.record_job_finish(job_id, "failed", detail=str(exc)[:240])
            raise

    # ------------------------------------------------------------------
    # 4. search_ocr_variants
    # ------------------------------------------------------------------

    async def search_ocr_variants(self, req: SearchOcrVariantsRequest) -> SearchOcrVariantsResponse:
        variants = build_variant_set(req.headword, req.extra_variants)
        dirty_rx = compile_dirty_ocr_regex(req.headword)
        skel = consonant_skeleton(req.headword)

        docs = self.storage.list_ocr_documents(
            ocr_id=req.ocr_id,
            artifact_id=req.artifact_id,
            provider=req.provider,
            limit=200,
        )
        # Prioritize FTS5 candidate hits first when searching across many cached documents
        if not req.ocr_id and not req.artifact_id and len(docs) > 25:
            fts_ids = self.storage.fts_candidate_ocr_ids(variants[:40], limit=100)
            if fts_ids:
                docs.sort(key=lambda d: (0 if d["ocr_id"] in fts_ids else 1))

        all_matches = []
        for doc in docs:
            hits = search_ocr_text_for_variants(
                doc=doc,
                headword=req.headword,
                variants=variants,
                dirty_regex=dirty_rx,
                fuzzy_threshold=req.fuzzy_threshold,
                context_chars=req.context_chars,
                max_hits_per_doc=min(15, req.max_matches),
            )
            all_matches.extend(hits)
            if len(all_matches) >= req.max_matches:
                break

        # Sort exact -> high -> moderate
        rank = {"exact": 0, "high": 1, "moderate": 2}
        all_matches.sort(key=lambda m: (rank.get(m.similarity_band, 9), m.char_offset))
        return SearchOcrVariantsResponse(
            headword=req.headword,
            consonant_skeleton=skel,
            dirty_ocr_regex=dirty_rx.pattern,
            variant_count=len(variants),
            sample_variants=variants[:25],
            documents_searched=len(docs),
            matches=all_matches[: req.max_matches],
        )

    # ------------------------------------------------------------------
    # 5. extract_scan_region
    # ------------------------------------------------------------------

    async def extract_scan_region(self, req: ExtractScanRegionRequest) -> ExtractScanRegionResponse:
        raw_tuple = self.storage.read_artifact_bytes(req.artifact_id)
        if not raw_tuple:
            raise ValueError(f"Unknown artifact_id '{req.artifact_id}'.")
        img_bytes, parent_meta = raw_tuple
        is_native_source = False
        # For normalized coordinates, crop directly from native-res master if preserved (true native pixels!)
        if req.normalized and parent_meta.get("native_artifact_id"):
            native_tup = self.storage.read_artifact_bytes(parent_meta["native_artifact_id"])
            if native_tup:
                img_bytes = native_tup[0]
                is_native_source = True
        elif not parent_meta.get("native_artifact_id"):
            # Source image was already at native resolution (<= max_dimension)
            is_native_source = True

        cropped_bytes, mime, w, h, box, src_w, src_h, res_source = await asyncio.wait_for(
            asyncio.to_thread(
                crop_image_region,
                img_bytes,
                x=req.x,
                y=req.y,
                width=req.width,
                height=req.height,
                normalized=req.normalized,
                upscale=req.upscale,
                enhance_contrast=req.enhance_contrast,
                image_format=req.image_format,
                is_native_source=is_native_source,
            ),
            timeout=self.settings.processing_timeout_seconds,
        )

        saved = self.storage.put_artifact(
            cache_key=None,
            kind="crop_image",
            provider=parent_meta["provider"],
            item_id=parent_meta["item_id"],
            page_number=parent_meta["page_number"],
            mime_type=mime,
            data=cropped_bytes,
            provenance=parent_meta["provenance"],
            width=w,
            height=h,
            native_width=src_w,
            native_height=src_h,
            parent_artifact_id=req.artifact_id,
        )
        b64, omit_reason = self._encode_inline_image(cropped_bytes, req.include_image_base64)
        return ExtractScanRegionResponse(
            crop_artifact_id=saved["artifact_id"],
            parent_artifact_id=req.artifact_id,
            provenance=saved["provenance"],
            crop_box_pixels=box,
            width=w,
            height=h,
            source_width=src_w,
            source_height=src_h,
            resolution_source=res_source,  # type: ignore[arg-type]
            upscale_factor=req.upscale,
            artifact_path_url=f"/v1/artifacts/{saved['artifact_id']}",
            image_mime_type=mime,
            image_base64=b64,
            image_inline_omitted_reason=omit_reason,
        )

    # ------------------------------------------------------------------
    # 6. get_retrieval_status
    # ------------------------------------------------------------------

    def get_retrieval_status(self) -> GetRetrievalStatusResponse:
        counts = self.storage.get_counts()
        prov_statuses: List[ProviderStatus] = []
        for pid, prov in self.providers.items():
            rl = self.settings.provider_rate_limits.get(pid)
            prov_statuses.append(
                ProviderStatus(
                    provider=pid,
                    enabled=True,
                    allowed_hosts=get_provider_allowed_hosts_display(pid),
                    requests_per_second=rl.requests_per_second if rl else 0.5,
                    max_concurrency=rl.max_concurrency if rl else 2,
                    terms_summary=prov.policy.terms_summary,
                )
            )
        jobs = [RetrievalJobSummary(**j) for j in self.storage.recent_jobs(limit=15)]
        return GetRetrievalStatusResponse(
            ok=True,
            version=__version__,
            uptime_seconds=round(time.monotonic() - self.started_at, 2),
            cache_dir=str(self.settings.cache_dir),
            cache_bytes_used=self.storage.get_cache_bytes_used(),
            max_cache_bytes=self.settings.max_cache_bytes,
            cached_artifacts_count=counts["cached_artifacts_count"],
            indexed_ocr_documents=counts["indexed_ocr_documents"],
            pending_source_access_requests=counts["pending_source_access_requests"],
            local_tesseract_available=resolve_tesseract_binary(self.settings.tesseract_cmd) is not None,
            providers=prov_statuses,
            recent_jobs=jobs,
        )

    # ------------------------------------------------------------------
    # 7. request_source_access
    # ------------------------------------------------------------------

    def request_source_access(self, req: RequestSourceAccessRequest) -> RequestSourceAccessResponse:
        rec = self.storage.create_source_access_request(req.model_dump())
        return RequestSourceAccessResponse(
            request_id=rec["request_id"],
            created_at=rec["created_at"],
            publication=req.publication,
            date_text=req.date_text,
            page_reference=req.page_reference,
            access_barrier=req.access_barrier,
        )
