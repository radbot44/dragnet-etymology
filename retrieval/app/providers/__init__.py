"""Archive provider registry."""

from __future__ import annotations

from typing import Dict, Iterable

from .base import ArchiveProvider
from .internet_archive import InternetArchiveProvider
from .loc import LocChroniclingAmericaProvider
from .wikimedia import WikimediaCommonsProvider


def build_provider_registry(enabled_providers: Iterable[str]) -> Dict[str, ArchiveProvider]:
    all_providers: Dict[str, ArchiveProvider] = {
        "loc": LocChroniclingAmericaProvider(),
        "internet_archive": InternetArchiveProvider(),
        "wikimedia_commons": WikimediaCommonsProvider(),
    }
    enabled = set(enabled_providers)
    return {k: v for k, v in all_providers.items() if k in enabled}
