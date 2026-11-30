"""Security regression tests: SSRF, private IPs, redirects, allowlists, auth, and path traversal."""

from __future__ import annotations

import httpx
import pytest

from app.http_client import RetrievalFetchError, SafeArchiveHttpClient
from app.rate_limit import RequestCoordinator
from app.security import (
    SecurityViolationError,
    is_host_allowed_for_provider,
    is_public_ip,
    validate_artifact_id,
    validate_outbound_url,
    verify_service_token,
)


def test_private_and_special_ips_blocked():
    blocked = [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.5.1",
        "192.168.1.10",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::1",
        "fc00::1",
        "fe80::1",
        "::ffff:127.0.0.1",
        "::ffff:169.254.169.254",
    ]
    for ip in blocked:
        assert not is_public_ip(ip), f"Expected non-public IP {ip} to be blocked"
    assert is_public_ip("93.184.216.34")
    assert is_public_ip("140.147.249.7")


def test_provider_allowlists_strict():
    assert is_host_allowed_for_provider("loc", "www.loc.gov")
    assert is_host_allowed_for_provider("loc", "tile.loc.gov")
    assert not is_host_allowed_for_provider("loc", "evil.example.com")
    assert not is_host_allowed_for_provider("loc", "archive.org")
    assert is_host_allowed_for_provider("internet_archive", "archive.org")
    assert is_host_allowed_for_provider("internet_archive", "ia801405.us.archive.org")
    assert is_host_allowed_for_provider("internet_archive", "dn721603.ca.archive.org")
    assert is_host_allowed_for_provider("internet_archive", "dn760101.eu.archive.org")
    assert is_host_allowed_for_provider("internet_archive", "dn720001.us.archive.org")
    assert not is_host_allowed_for_provider("internet_archive", "ia.evil.org")
    assert not is_host_allowed_for_provider("internet_archive", "dn721603.ca.evil.org")
    assert is_host_allowed_for_provider("wikimedia_commons", "commons.wikimedia.org")
    assert is_host_allowed_for_provider("wikimedia_commons", "upload.wikimedia.org")


def test_outbound_url_rejects_http_creds_ports_and_unlisted_hosts():
    with pytest.raises(SecurityViolationError):
        validate_outbound_url("http://www.loc.gov/collections/", "loc", resolve_dns=False)
    with pytest.raises(SecurityViolationError):
        validate_outbound_url("https://user:pass@www.loc.gov/", "loc", resolve_dns=False)
    with pytest.raises(SecurityViolationError):
        validate_outbound_url("https://www.loc.gov:8443/", "loc", resolve_dns=False)
    with pytest.raises(SecurityViolationError):
        validate_outbound_url("https://169.254.169.254/latest/meta-data/", "loc", resolve_dns=False)
    with pytest.raises(SecurityViolationError):
        validate_outbound_url("https://newspapers.com/image/12345", "loc", resolve_dns=False)
    assert validate_outbound_url("https://www.loc.gov/collections/chronicling-america/?fo=json", "loc", resolve_dns=False)


@pytest.mark.asyncio
async def test_redirect_to_private_or_unlisted_host_is_blocked(test_settings):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "www.loc.gov":
            return httpx.Response(302, headers={"Location": "http://127.0.0.1:8080/secret"})
        return httpx.Response(200, content=b"should-never-reach")

    client = SafeArchiveHttpClient(
        test_settings,
        RequestCoordinator(test_settings.provider_rate_limits),
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )
    try:
        with pytest.raises(SecurityViolationError):
            await client.get_bytes("loc", "https://www.loc.gov/item/test")
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_download_byte_limit_enforced(test_settings):
    test_settings.max_download_bytes = 1024

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"A" * 4096, headers={"Content-Type": "application/octet-stream"})

    client = SafeArchiveHttpClient(
        test_settings,
        RequestCoordinator(test_settings.provider_rate_limits),
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )
    try:
        with pytest.raises(RetrievalFetchError) as exc_info:
            await client.get_bytes("loc", "https://www.loc.gov/item/huge")
        assert exc_info.value.access_status == "size_limit_exceeded"
    finally:
        await client.aclose()


def test_artifact_id_prevents_path_traversal():
    with pytest.raises(SecurityViolationError):
        validate_artifact_id("../../etc/passwd")
    with pytest.raises(SecurityViolationError):
        validate_artifact_id("..\\windows\\system32")
    assert validate_artifact_id("a" * 24) == "a" * 24


def test_token_verification_rejects_empty():
    assert not verify_service_token("", "")
    assert not verify_service_token("abc", "")
    assert not verify_service_token("wrong", "expected-secret")
    assert verify_service_token("expected-secret", "expected-secret")
