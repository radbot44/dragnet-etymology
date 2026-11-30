"""Centralized request queue, per-provider rate limiter, and concurrency bounds."""

from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager
from typing import AsyncIterator, Dict

from .config import ProviderRateLimitConfig


class _ProviderBucket:
    def __init__(self, cfg: ProviderRateLimitConfig) -> None:
        self.rps = max(0.05, float(cfg.requests_per_second))
        self.capacity = max(1.0, float(cfg.burst))
        self.tokens = self.capacity
        self.last_refill = time.monotonic()
        self.lock = asyncio.Lock()
        self.semaphore = asyncio.Semaphore(max(1, int(cfg.max_concurrency)))

    async def acquire_token(self) -> None:
        async with self.lock:
            now = time.monotonic()
            elapsed = max(0.0, now - self.last_refill)
            self.tokens = min(self.capacity, self.tokens + elapsed * self.rps)
            self.last_refill = now
            if self.tokens < 1.0:
                wait_s = (1.0 - self.tokens) / self.rps
                await asyncio.sleep(wait_s)
                self.tokens = 0.0
                self.last_refill = time.monotonic()
            else:
                self.tokens -= 1.0


class RequestCoordinator:
    """Enforces global concurrency, per-provider concurrency, and per-provider rate limits."""

    def __init__(
        self,
        provider_configs: Dict[str, ProviderRateLimitConfig],
        max_concurrent_requests: int = 4,
        max_concurrent_pdf_jobs: int = 2,
    ) -> None:
        self._global_sem = asyncio.Semaphore(max(1, max_concurrent_requests))
        self._pdf_sem = asyncio.Semaphore(max(1, max_concurrent_pdf_jobs))
        self._buckets: Dict[str, _ProviderBucket] = {
            name: _ProviderBucket(cfg) for name, cfg in provider_configs.items()
        }
        self._default_cfg = ProviderRateLimitConfig()

    def _get_bucket(self, provider: str) -> _ProviderBucket:
        if provider not in self._buckets:
            self._buckets[provider] = _ProviderBucket(self._default_cfg)
        return self._buckets[provider]

    @asynccontextmanager
    async def acquire_provider_slot(self, provider: str) -> AsyncIterator[None]:
        bucket = self._get_bucket(provider)
        async with self._global_sem:
            async with bucket.semaphore:
                await bucket.acquire_token()
                yield

    @asynccontextmanager
    async def acquire_pdf_slot(self) -> AsyncIterator[None]:
        async with self._pdf_sem:
            yield
