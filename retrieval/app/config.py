"""Configuration management for the DRAgNEt Archival Retrieval Service."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional


@dataclass(frozen=True)
class ProviderRateLimitConfig:
    requests_per_second: float = 0.5
    burst: int = 2
    max_concurrency: int = 2


DEFAULT_PROVIDER_RATE_LIMITS: Dict[str, ProviderRateLimitConfig] = {
    "loc": ProviderRateLimitConfig(requests_per_second=0.4, burst=2, max_concurrency=2),
    "internet_archive": ProviderRateLimitConfig(requests_per_second=0.5, burst=2, max_concurrency=2),
    "wikimedia_commons": ProviderRateLimitConfig(requests_per_second=1.0, burst=3, max_concurrency=2),
}


@dataclass
class Settings:
    host: str = "127.0.0.1"
    port: int = 8788
    log_level: str = "INFO"
    api_key: str = ""
    cache_dir: Path = field(default_factory=lambda: Path(__file__).resolve().parent.parent / "cache")
    max_cache_bytes: int = 2 * 1024 * 1024 * 1024  # 2 GiB
    max_download_bytes: int = 50 * 1024 * 1024  # 50 MiB per remote object
    max_inline_image_bytes: int = 1_572_864  # 1.5 MiB for MCP inline image payloads
    request_timeout_seconds: float = 30.0
    processing_timeout_seconds: float = 45.0
    max_concurrent_requests: int = 4
    max_concurrent_pdf_jobs: int = 2
    user_agent: str = (
        "DRAgNEt-Archival-Retrieval/1.0 (+https://dragnet.tch.one; deterministic historical lexicography research)"
    )
    tesseract_cmd: Optional[str] = None
    enabled_providers: List[str] = field(
        default_factory=lambda: ["loc", "internet_archive", "wikimedia_commons"]
    )
    provider_rate_limits: Dict[str, ProviderRateLimitConfig] = field(
        default_factory=lambda: dict(DEFAULT_PROVIDER_RATE_LIMITS)
    )

    @property
    def db_path(self) -> Path:
        return self.cache_dir / "retrieval.sqlite3"

    @property
    def artifacts_dir(self) -> Path:
        return self.cache_dir / "artifacts"


def _parse_dotenv(path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            values[key] = val
    return values


def load_settings(
    config_path: Optional[Path] = None,
    env_override: Optional[Dict[str, str]] = None,
) -> Settings:
    """Load settings from optional JSON config, retrieval/.env, and environment variables."""
    service_root = Path(__file__).resolve().parent.parent
    dotenv_values = _parse_dotenv(service_root / ".env")
    env: Dict[str, str] = {}
    env.update(dotenv_values)
    env.update(os.environ)
    if env_override:
        env.update(env_override)

    raw_cfg: Dict[str, object] = {}
    resolved_cfg_path = config_path
    if resolved_cfg_path is None:
        env_cfg = env.get("RETRIEVAL_CONFIG_PATH", "").strip()
        if env_cfg:
            resolved_cfg_path = Path(env_cfg)
        elif (service_root / "config.local.json").is_file():
            resolved_cfg_path = service_root / "config.local.json"

    if resolved_cfg_path and resolved_cfg_path.is_file():
        raw_cfg = json.loads(resolved_cfg_path.read_text(encoding="utf-8"))

    settings = Settings()
    if isinstance(raw_cfg.get("host"), str):
        settings.host = raw_cfg["host"]
    if isinstance(raw_cfg.get("port"), int):
        settings.port = raw_cfg["port"]
    if isinstance(raw_cfg.get("log_level"), str):
        settings.log_level = raw_cfg["log_level"].upper()
    if isinstance(raw_cfg.get("cache_dir"), str) and raw_cfg["cache_dir"].strip():
        p = Path(raw_cfg["cache_dir"])
        settings.cache_dir = p if p.is_absolute() else (service_root / p).resolve()
    if isinstance(raw_cfg.get("max_cache_bytes"), int) and raw_cfg["max_cache_bytes"] > 0:
        settings.max_cache_bytes = raw_cfg["max_cache_bytes"]
    if isinstance(raw_cfg.get("max_download_bytes"), int) and raw_cfg["max_download_bytes"] > 0:
        settings.max_download_bytes = raw_cfg["max_download_bytes"]
    if isinstance(raw_cfg.get("max_inline_image_bytes"), int) and raw_cfg["max_inline_image_bytes"] > 0:
        settings.max_inline_image_bytes = raw_cfg["max_inline_image_bytes"]
    if isinstance(raw_cfg.get("request_timeout_seconds"), (int, float)):
        settings.request_timeout_seconds = float(raw_cfg["request_timeout_seconds"])
    if isinstance(raw_cfg.get("processing_timeout_seconds"), (int, float)):
        settings.processing_timeout_seconds = float(raw_cfg["processing_timeout_seconds"])
    if isinstance(raw_cfg.get("max_concurrent_requests"), int):
        settings.max_concurrent_requests = max(1, raw_cfg["max_concurrent_requests"])
    if isinstance(raw_cfg.get("max_concurrent_pdf_jobs"), int):
        settings.max_concurrent_pdf_jobs = max(1, raw_cfg["max_concurrent_pdf_jobs"])
    if isinstance(raw_cfg.get("user_agent"), str) and raw_cfg["user_agent"].strip():
        settings.user_agent = raw_cfg["user_agent"].strip()
    if isinstance(raw_cfg.get("tesseract_cmd"), str) and raw_cfg["tesseract_cmd"].strip():
        settings.tesseract_cmd = raw_cfg["tesseract_cmd"].strip()
    if isinstance(raw_cfg.get("enabled_providers"), list):
        settings.enabled_providers = [str(p).strip() for p in raw_cfg["enabled_providers"] if str(p).strip()]
    if isinstance(raw_cfg.get("provider_rate_limits"), dict):
        merged = dict(DEFAULT_PROVIDER_RATE_LIMITS)
        for prov, rl in raw_cfg["provider_rate_limits"].items():
            if isinstance(rl, dict):
                merged[str(prov)] = ProviderRateLimitConfig(
                    requests_per_second=float(rl.get("requests_per_second", 0.5)),
                    burst=int(rl.get("burst", 2)),
                    max_concurrency=int(rl.get("max_concurrency", 2)),
                )
        settings.provider_rate_limits = merged

    # Environment variable overrides (secrets must come from env / .env, never committed JSON)
    if env.get("RETRIEVAL_API_KEY"):
        settings.api_key = env["RETRIEVAL_API_KEY"].strip()
    if env.get("RETRIEVAL_HOST"):
        settings.host = env["RETRIEVAL_HOST"].strip()
    if env.get("RETRIEVAL_PORT"):
        settings.port = int(env["RETRIEVAL_PORT"])
    if env.get("RETRIEVAL_LOG_LEVEL"):
        settings.log_level = env["RETRIEVAL_LOG_LEVEL"].strip().upper()
    if env.get("RETRIEVAL_CACHE_DIR"):
        p = Path(env["RETRIEVAL_CACHE_DIR"].strip())
        settings.cache_dir = p if p.is_absolute() else (service_root / p).resolve()
    if env.get("RETRIEVAL_MAX_CACHE_BYTES"):
        settings.max_cache_bytes = max(1_048_576, int(env["RETRIEVAL_MAX_CACHE_BYTES"]))
    if env.get("RETRIEVAL_TESSERACT_CMD"):
        settings.tesseract_cmd = env["RETRIEVAL_TESSERACT_CMD"].strip()

    settings.cache_dir.mkdir(parents=True, exist_ok=True)
    settings.artifacts_dir.mkdir(parents=True, exist_ok=True)
    return settings
