"""Security guards: service authentication, SSRF defense, redirect & allowlist validation."""

from __future__ import annotations

import hmac
import ipaddress
import re
import socket
from typing import Iterable, Optional, Set, Tuple
from urllib.parse import urlparse


class SecurityViolationError(ValueError):
    """Raised when a URL, host, IP, redirect, or artifact path violates security policy."""


# Explicit provider host allowlists — never allow arbitrary user-supplied hosts.
PROVIDER_ALLOWED_HOSTS: dict[str, Set[str]] = {
    "loc": {
        "www.loc.gov",
        "loc.gov",
        "tile.loc.gov",
        "chroniclingamerica.loc.gov",
        "cdn.loc.gov",
    },
    "internet_archive": {
        "archive.org",
        "www.archive.org",
        "iiif.archive.org",
        "ia600000.us.archive.org",  # pattern matched via suffix below
    },
    "wikimedia_commons": {
        "commons.wikimedia.org",
        "upload.wikimedia.org",
    },
}

# Permitted subdomain suffixes for dynamic IA storage/CDN nodes
# (e.g., ia801405.us.archive.org, dn721603.ca.archive.org, dn760101.eu.archive.org)
PROVIDER_ALLOWED_HOST_PATTERNS: dict[str, Tuple[re.Pattern[str], ...]] = {
    "loc": (),
    "internet_archive": (
        re.compile(r"^ia\d+\.(?:us|ca|eu)\.archive\.org$", re.IGNORECASE),
        re.compile(r"^dn\d+\.(?:ca|eu|us)(?:\.us)?\.archive\.org$", re.IGNORECASE),
    ),
    "wikimedia_commons": (),
}

ARTIFACT_ID_RE = re.compile(r"^[a-f0-9]{16,64}$")


def verify_service_token(provided: Optional[str], expected: str) -> bool:
    """Constant-time token comparison. Rejects empty expected tokens."""
    if not expected or not provided:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


def extract_bearer_or_header_token(authorization: Optional[str], x_retrieval_token: Optional[str]) -> Optional[str]:
    if x_retrieval_token and x_retrieval_token.strip():
        return x_retrieval_token.strip()
    if authorization:
        m = re.match(r"^Bearer\s+(.+)$", authorization.strip(), re.IGNORECASE)
        if m:
            return m.group(1).strip()
    return None


def is_host_allowed_for_provider(provider: str, hostname: str) -> bool:
    host = hostname.strip().lower().rstrip(".")
    if not host:
        return False
    exact = PROVIDER_ALLOWED_HOSTS.get(provider, set())
    if host in exact:
        return True
    for pat in PROVIDER_ALLOWED_HOST_PATTERNS.get(provider, ()):
        if pat.match(host):
            return True
    return False


def get_provider_allowed_hosts_display(provider: str) -> list[str]:
    hosts = sorted(PROVIDER_ALLOWED_HOSTS.get(provider, set()) - {"ia600000.us.archive.org"})
    if provider == "internet_archive":
        hosts.append("ia*.{us,ca,eu}.archive.org")
        hosts.append("dn*.{ca,eu,us}.archive.org")
    return hosts


def is_public_ip(ip_str: str) -> bool:
    """Return True strictly for globally routable public IPs (blocks loopback, RFC1918, link-local, CG-NAT, multicast, reserved)."""
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_multicast or addr.is_reserved or addr.is_unspecified:
        return False
    # Block Carrier-Grade NAT (100.64.0.0/10) explicitly as well
    if isinstance(addr, ipaddress.IPv4Address) and addr in ipaddress.IPv4Network("100.64.0.0/10"):
        return False
    # Block IPv4-mapped IPv6 addresses pointing to non-public IPv4
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return is_public_ip(str(addr.ipv4_mapped))
    return addr.is_global


def resolve_and_validate_host_ips(hostname: str, port: int = 443) -> list[str]:
    """Resolve DNS and verify every returned address is a globally routable public IP."""
    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise SecurityViolationError(f"DNS resolution failed for host '{hostname}': {exc}") from exc

    ips: list[str] = []
    for info in infos:
        sockaddr = info[4]
        ip_str = str(sockaddr[0])
        if not is_public_ip(ip_str):
            raise SecurityViolationError(
                f"SSRF protection blocked non-public IP '{ip_str}' resolved for host '{hostname}'."
            )
        if ip_str not in ips:
            ips.append(ip_str)
    if not ips:
        raise SecurityViolationError(f"No IP addresses resolved for host '{hostname}'.")
    return ips


def validate_outbound_url(
    url: str,
    provider: str,
    *,
    resolve_dns: bool = True,
    allowed_schemes: Iterable[str] = ("https",),
) -> str:
    """Validate an outbound archive URL against scheme, explicit provider allowlist, and SSRF IP rules."""
    if not url or not isinstance(url, str):
        raise SecurityViolationError("Outbound URL must be a non-empty string.")
    parsed = urlparse(url.strip())
    scheme = (parsed.scheme or "").lower()
    if scheme not in set(allowed_schemes):
        raise SecurityViolationError(f"Disallowed URL scheme '{scheme}'; only {sorted(allowed_schemes)} permitted.")
    if parsed.username or parsed.password:
        raise SecurityViolationError("Embedded credentials in URLs are prohibited.")
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not hostname:
        raise SecurityViolationError("Outbound URL missing hostname.")
    if parsed.port not in (None, 443):
        raise SecurityViolationError(f"Non-standard port '{parsed.port}' is prohibited.")
    if not is_host_allowed_for_provider(provider, hostname):
        raise SecurityViolationError(
            f"Host '{hostname}' is not in the explicit allowlist for provider '{provider}'."
        )
    # Reject raw IP literals even if somehow passed
    try:
        ipaddress.ip_address(hostname)
        raise SecurityViolationError("Direct IP address URLs are prohibited.")
    except ValueError:
        pass
    if resolve_dns:
        resolve_and_validate_host_ips(hostname, parsed.port or 443)
    return parsed.geturl()


def validate_artifact_id(artifact_id: str) -> str:
    clean = (artifact_id or "").strip().lower()
    if not ARTIFACT_ID_RE.match(clean):
        raise SecurityViolationError("Invalid artifact_id format.")
    return clean
