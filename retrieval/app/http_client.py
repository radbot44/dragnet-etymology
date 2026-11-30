"""SSRF-safe, redirect-validated, rate-limited, backoff-aware, negatively-cached, byte-bounded HTTPX client."""

from __future__ import annotations

import asyncio
import email.utils
import hashlib
import logging
import time
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode, urljoin

import httpx

from .config import Settings
from .rate_limit import RequestCoordinator
from .security import SecurityViolationError, validate_outbound_url

logger = logging.getLogger("dragnet.retrieval.http")

MAX_REDIRECTS = 5
MAX_RATE_LIMIT_RETRIES = 2
MAX_RETRY_AFTER_SECONDS = 20.0
NEGATIVE_CACHE_TTL_SECONDS = 300.0
NEGATIVE_CACHE_MAX_ENTRIES = 512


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


def parse_retry_after(header_value: Optional[str]) -> Optional[float]:
    """Parse HTTP Retry-After header (integer seconds or HTTP-date) into bounded seconds."""
    if not header_value:
        return None
    raw = header_value.strip()
    if raw.isdigit():
        return max(0.5, min(float(int(raw)), MAX_RETRY_AFTER_SECONDS))
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt is not None:
            delta = dt.timestamp() - time.time()
            if delta > 0:
                return max(0.5, min(delta, MAX_RETRY_AFTER_SECONDS))
    except Exception:
        pass
    return None


class SafeArchiveHttpClient:
    """Performs bounded, allowlisted, SSRF-protected requests with Retry-After backoff and negative caching."""

    def __init__(
        self,
        settings: Settings,
        coordinator: RequestCoordinator,
        *,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        resolve_dns: bool = True,
        backoff_base_seconds: float = 2.5,
    ) -> None:
        self._settings = settings
        self._coordinator = coordinator
        self._resolve_dns = resolve_dns
        self._backoff_base = max(0.05, backoff_base_seconds)
        # Negative cache for stable 404 / 403 access_restricted responses: key -> (expires_at, status_code, access_status, msg)
        self._negative_cache: Dict[str, Tuple[float, int, str, str]] = {}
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

    def _neg_cache_key(self, provider: str, url: str, params: Optional[Dict[str, Any]]) -> str:
        if not params:
            return f"{provider}|{url}"
        flat = sorted((str(k), str(v)) for k, v in params.items())
        return f"{provider}|{url}?{urlencode(flat)}"

    def _check_negative_cache(self, key: str) -> None:
        entry = self._negative_cache.get(key)
        if not entry:
            return
        expires_at, status_code, access_status, message = entry
        if time.monotonic() < expires_at:
            raise RetrievalFetchError(
                f"{message} (cached negative response)",
                status_code=status_code,
                access_status=access_status,
            )
        self._negative_cache.pop(key, None)

    def _store_negative_cache(self, key: str, status_code: int, access_status: str, message: str) -> None:
        if len(self._negative_cache) >= NEGATIVE_CACHE_MAX_ENTRIES:
            now = time.monotonic()
            expired = [k for k, v in self._negative_cache.items() if v[0] <= now]
            for k in expired:
                self._negative_cache.pop(k, None)
            if len(self._negative_cache) >= NEGATIVE_CACHE_MAX_ENTRIES:
                self._negative_cache.pop(next(iter(self._negative_cache)))
        self._negative_cache[key] = (
            time.monotonic() + NEGATIVE_CACHE_TTL_SECONDS,
            status_code,
            access_status,
            message,
        )

    async def get_bytes(
        self,
        provider: str,
        url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        max_bytes: Optional[int] = None,
    ) -> BoundedHttpResponse:
        """Fetch an allowlisted URL with per-hop SSRF validation, Retry-After exponential backoff, and byte caps."""
        byte_limit = min(max_bytes or self._settings.max_download_bytes, self._settings.max_download_bytes)
        initial_url = validate_outbound_url(url, provider, resolve_dns=self._resolve_dns)
        neg_key = self._neg_cache_key(provider, initial_url, params)
        self._check_negative_cache(neg_key)

        for attempt in range(MAX_RATE_LIMIT_RETRIES + 1):
            current_url = initial_url
            req_params = params
            retry_wait: Optional[float] = None

            async with self._coordinator.acquire_provider_slot(provider):
                for hop in range(MAX_REDIRECTS + 1):
                    logger.info("HTTP GET [%s] attempt=%d hop=%d url=%s", provider, attempt, hop, current_url)
                    try:
                        async with self._client.stream(
                            "GET", current_url, params=req_params, headers=headers
                        ) as resp:
                            req_params = None  # Only attach query params on initial hop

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

                            if resp.status_code in (429, 503):
                                ra_raw = resp.headers.get("retry-after")
                                parsed_ra = parse_retry_after(ra_raw)
                                backoff = parsed_ra if parsed_ra is not None else min(
                                    self._backoff_base * (2 ** attempt), MAX_RETRY_AFTER_SECONDS
                                )
                                await self._coordinator.notify_rate_limited(provider, backoff)
                                if attempt < MAX_RATE_LIMIT_RETRIES:
                                    logger.warning(
                                        "Provider '%s' returned HTTP %d (Retry-After=%s); backing off %.1fs (attempt %d/%d)",
                                        provider,
                                        resp.status_code,
                                        ra_raw or "unspecified",
                                        backoff,
                                        attempt + 1,
                                        MAX_RATE_LIMIT_RETRIES,
                                    )
                                    retry_wait = backoff
                                    break
                                raise RetrievalFetchError(
                                    f"Provider '{provider}' rate-limited request after {attempt + 1} attempts "
                                    f"(HTTP {resp.status_code}; Retry-After={ra_raw or 'unspecified'}).",
                                    status_code=resp.status_code,
                                    access_status="rate_limited",
                                )

                            if resp.status_code in (401, 403):
                                msg = (
                                    f"Provider '{provider}' denied access (HTTP {resp.status_code}). "
                                    "Do not bypass access controls."
                                )
                                self._store_negative_cache(neg_key, resp.status_code, "access_restricted", msg)
                                raise RetrievalFetchError(
                                    msg,
                                    status_code=resp.status_code,
                                    access_status="access_restricted",
                                )

                            if resp.status_code == 404:
                                msg = f"Resource not found on provider '{provider}' (HTTP 404)."
                                self._store_negative_cache(neg_key, 404, "not_found", msg)
                                raise RetrievalFetchError(msg, status_code=404, access_status="not_found")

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

                            content_type = (
                                resp.headers.get("content-type", "application/octet-stream").split(";")[0].strip().lower()
                            )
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
                        if attempt < MAX_RATE_LIMIT_RETRIES and provider == "loc":
                            backoff = min(self._backoff_base * (2 ** attempt), 8.0)
                            logger.warning("LoC request timed out; backing off %.1fs before retry.", backoff)
                            retry_wait = backoff
                            break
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
                else:
                    raise RetrievalFetchError(
                        f"Exceeded maximum redirects ({MAX_REDIRECTS}) for provider '{provider}'.",
                        status_code=508,
                        access_status="too_many_redirects",
                    )

            if retry_wait is not None:
                await asyncio.sleep(retry_wait)

        raise RetrievalFetchError(
            f"Provider '{provider}' failed after retries.",
            status_code=502,
            access_status="upstream_error",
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
