"""SSRF-safe, redirect-validated, rate-limited, byte-bounded HTTPX client."""

from __future__ import annotations

import asyncio
import hashlib
import logging
from dataclasses import dataclass
from typing import Any, Dict, Optional
from urllib.parse import urljoin

import httpx

from .config import Settings
from .rate_limit import RequestCoordinator
from .security import SecurityViolationError, validate_outbound_url

logger = logging.getLogger("dragnet.retrieval.http")

MAX_REDIRECTS = 5


class RetrievalFetchError(RuntimeError):
    """Structured error for unreachable, blocked, or oversized upstream resources."""

    def __init__(self, message: str, *, status_code: Optional[int] = None, access_status: str = "upstream_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.access_status = access_status


@dataclass
class BoundedHttpResponse:
    final_url: str
    status_code: int
    content_type: str
    content: bytes
    sha256: str
    headers: Dict[str, str]


class SafeArchiveHttpClient:
    """Performs bounded, allowlisted, SSRF-protected requests to approved archive providers."""

    def __init__(
        self,
        settings: Settings,
        coordinator: RequestCoordinator,
        *,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        resolve_dns: bool = True,
    ) -> None:
        self._settings = settings
        self._coordinator = coordinator
        self._resolve_dns = resolve_dns
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.request_timeout_seconds, connect=15.0),
            follow_redirects=False,
            headers={
                "User-Agent": settings.user_agent,
                "Accept": "*/*",
            },
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def get_bytes(
        self,
        provider: str,
        url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        max_bytes: Optional[int] = None,
    ) -> BoundedHttpResponse:
        """Fetch an allowlisted URL with per-hop redirect SSRF validation and strict byte caps."""
        byte_limit = min(max_bytes or self._settings.max_download_bytes, self._settings.max_download_bytes)
        current_url = validate_outbound_url(url, provider, resolve_dns=self._resolve_dns)
        req_params = params

        async with self._coordinator.acquire_provider_slot(provider):
            for hop in range(MAX_REDIRECTS + 1):
                logger.info("HTTP GET [%s] hop=%d url=%s", provider, hop, current_url)
                try:
                    async with self._client.stream(
                        "GET", current_url, params=req_params, headers=headers
                    ) as resp:
                        req_params = None  # Only attach query params on initial request

                        if resp.status_code in (301, 302, 303, 307, 308):
                            location = resp.headers.get("location")
                            if not location:
                                raise RetrievalFetchError(
                                    f"Redirect {resp.status_code} missing Location header.",
                                    status_code=resp.status_code,
                                    access_status="upstream_error",
                                )
                            next_url = urljoin(str(resp.url), location)
                            current_url = validate_outbound_url(next_url, provider, resolve_dns=self._resolve_dns)
                            continue

                        if resp.status_code == 429:
                            retry_after = resp.headers.get("retry-after", "")
                            raise RetrievalFetchError(
                                f"Provider '{provider}' rate-limited request (HTTP 429; Retry-After={retry_after or 'unspecified'}).",
                                status_code=429,
                                access_status="rate_limited",
                            )
                        if resp.status_code in (401, 403):
                            raise RetrievalFetchError(
                                f"Provider '{provider}' denied access (HTTP {resp.status_code}). Do not bypass access controls.",
                                status_code=resp.status_code,
                                access_status="access_restricted",
                            )
                        if resp.status_code == 404:
                            raise RetrievalFetchError(
                                f"Resource not found on provider '{provider}' (HTTP 404).",
                                status_code=404,
                                access_status="not_found",
                            )
                        if resp.status_code >= 400:
                            raise RetrievalFetchError(
                                f"Provider '{provider}' returned HTTP {resp.status_code}.",
                                status_code=resp.status_code,
                                access_status="upstream_error",
                            )

                        content_length = resp.headers.get("content-length")
                        if content_length and content_length.isdigit() and int(content_length) > byte_limit:
                            raise RetrievalFetchError(
                                f"Remote object ({int(content_length)} bytes) exceeds bounded download limit ({byte_limit} bytes).",
                                status_code=413,
                                access_status="size_limit_exceeded",
                            )

                        chunks = bytearray()
                        hasher = hashlib.sha256()
                        async for chunk in resp.aiter_bytes(chunk_size=65536):
                            if len(chunks) + len(chunk) > byte_limit:
                                raise RetrievalFetchError(
                                    f"Streamed response exceeded bounded download limit ({byte_limit} bytes).",
                                    status_code=413,
                                    access_status="size_limit_exceeded",
                                )
                            chunks.extend(chunk)
                            hasher.update(chunk)

                        content_type = resp.headers.get("content-type", "application/octet-stream").split(";")[0].strip().lower()
                        return BoundedHttpResponse(
                            final_url=str(resp.url),
                            status_code=resp.status_code,
                            content_type=content_type,
                            content=bytes(chunks),
                            sha256=hasher.hexdigest(),
                            headers={k.lower(): v for k, v in resp.headers.items()},
                        )
                except (SecurityViolationError, RetrievalFetchError):
                    raise
                except httpx.TimeoutException as exc:
                    raise RetrievalFetchError(
                        f"Timed out contacting provider '{provider}' after {self._settings.request_timeout_seconds}s.",
                        status_code=504,
                        access_status="timeout",
                    ) from exc
                except httpx.HTTPError as exc:
                    raise RetrievalFetchError(
                        f"Network error contacting provider '{provider}': {exc}",
                        status_code=502,
                        access_status="network_error",
                    ) from exc

            raise RetrievalFetchError(
                f"Exceeded maximum redirects ({MAX_REDIRECTS}) for provider '{provider}'.",
                status_code=508,
                access_status="too_many_redirects",
            )

    async def get_json(
        self,
        provider: str,
        url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        max_bytes: int = 10 * 1024 * 1024,
    ) -> tuple[Any, BoundedHttpResponse]:
        hdrs = {"Accept": "application/json"}
        if headers:
            hdrs.update(headers)
        resp = await self.get_bytes(provider, url, params=params, headers=hdrs, max_bytes=max_bytes)
        try:
            import json
            return json.loads(resp.content.decode("utf-8")), resp
        except Exception as exc:
            raise RetrievalFetchError(
                f"Provider '{provider}' returned non-JSON payload (content-type={resp.content_type}).",
                status_code=502,
                access_status="invalid_response",
            ) from exc
