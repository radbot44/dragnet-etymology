# DRAgNEt Archival Retrieval Service — Security Assessment

## 1. Threat Model & Trust Boundaries

The service bridges a public Cloudflare Worker (`dragnet.tch.one`) to a local Windows host (**Vigrid**) over a **Cloudflare Tunnel**. Its primary security objectives are:
1. Prevent the retrieval service from being abused as an open HTTP proxy or SSRF pivot into Vigrid's local network.
2. Prevent unauthorized callers from reaching Vigrid even if the tunnel hostname is discovered.
3. Prevent resource exhaustion (disk, memory, CPU, or upstream archive abuse) from oversized PDFs, decompression bombs, or request floods.
4. Preserve strict isolation from canonical DRAgNEt research pipelines and citation ledgers.
5. Respect archive terms, rights boundaries, and access controls (no paywall/CAPTCHA/CDL bypass).

---

## 2. Implemented Controls

| Risk Area | Control Implemented | Verification |
| :--- | :--- | :--- |
| **Open HTTP Proxy / Arbitrary URLs** | Explicit per-provider host allowlists (`PROVIDER_ALLOWED_HOSTS` and strict regexes `ia\d+\.us\.archive\.org` / `dn\d+\.ca\.us\.archive\.org` in `retrieval/app/security.py`). Only `https://` on standard port 443 is permitted; embedded credentials and raw IP literals are rejected. | `test_provider_allowlists_strict`, `test_outbound_url_rejects_http_creds_ports_and_unlisted_hosts` |
| **SSRF & Redirect Pivoting** | `httpx.AsyncClient(follow_redirects=False)` with manual redirect handling (max 5 hops). Every initial URL and every `Location` redirect hop is validated against both the provider allowlist AND DNS resolution (`resolve_and_validate_host_ips`), blocking loopback, RFC1918 private networks, link-local (`169.254.0.0/16`), CG-NAT (`100.64.0.0/10`), multicast, reserved, and IPv4-mapped IPv6 non-public addresses. | `test_private_and_special_ips_blocked`, `test_redirect_to_private_or_unlisted_host_is_blocked` |
| **Service Authentication** | Separate `RETRIEVAL_API_KEY` (distinct from `DRAGNET_API_KEY`), verified with constant-time `hmac.compare_digest`. Service refuses authenticated routes with HTTP 503 if `RETRIEVAL_API_KEY` is unset; `start.ps1` refuses to boot with empty/placeholder keys. Optional Cloudflare Access Service Token (`CF-Access-Client-Id` / `CF-Access-Client-Secret`) supported at the tunnel edge. | `test_token_verification_rejects_empty`, `test_end_to_end_fastapi_with_mocked_providers`, `worker/archival-retrieval.test.mjs` |
| **Local Filesystem Exposure** | No arbitrary file paths accepted from API callers. Artifact retrieval strictly validates `^[a-f0-9]{16,64}$` on both the Worker (`proxyRetrievalArtifact`) and Vigrid (`validate_artifact_id`) and resolves files only within `settings.artifacts_dir`. | `test_artifact_id_prevents_path_traversal`, `worker/archival-retrieval.test.mjs` |
| **Resource Exhaustion (Memory / Disk / CPU)** | Streaming download cap (`max_download_bytes`, default 50 MiB), Pillow decompression-bomb cap (`Image.MAX_IMAGE_PIXELS = 80_000_000`), PyMuPDF single-page bounded zoom rendering, `max_concurrent_requests` & `max_concurrent_pdf_jobs` semaphores, `processing_timeout_seconds`, and automatic SQLite-backed LRU cache eviction (`max_cache_bytes`). | `test_download_byte_limit_enforced`, `test_cache_lru_eviction_respects_max_bytes`, `test_bounded_pdf_page_extraction_and_crop` |
| **Upstream Rate-Limit Abuse** | Centralized `RequestCoordinator` enforces per-provider token buckets (`loc`: 0.4 req/s, `internet_archive`: 0.5 req/s, `wikimedia_commons`: 1.0 req/s) and per-provider concurrency caps. HTTP 429 is reported cleanly without aggressive retry loops. | `retrieval/app/rate_limit.py`, `retrieval/app/http_client.py` |
| **Access-Control / Rights Compliance** | Internet Archive `access-restricted-item: true` items are refused with HTTP 403 (`access_status: "access_restricted"`). HTTP 401/403 from any upstream archive is surfaced cleanly without circumvention; inaccessible leads are logged via `request_source_access`. | `test_end_to_end_fastapi_with_mocked_providers` |
| **Credential Hygiene** | `retrieval/.env` and `retrieval/config.local.json` are excluded in `.gitignore`. Secrets are loaded from environment variables / `.env`, never committed to Git. | `.gitignore`, `retrieval/.env.example` |
| **Pipeline Isolation** | `worker/archival-retrieval.ts` never accesses `env.DB` (`targets`, `runs`, `citations`, `agent_assignments`) or `env.SCANS`. Vigrid offline/unconfigured states degrade gracefully without affecting any existing DRAgNEt endpoint. | `worker/archival-retrieval.test.mjs` |

---

## 3. Residual Risks & Operational Recommendations

1. **DNS Rebinding (TOCTOU):** Validating resolved IPs before `httpx` connects mitigates standard SSRF and redirect-to-private-IP attacks, though a malicious authoritative DNS server could theoretically return a different IP on a second lookup. Because outbound hosts are strictly allowlisted to trusted institutional domains (`loc.gov`, `archive.org`, `wikimedia.org`), this risk is very low.
2. **Tunnel Edge Defense-in-Depth:** Enable a Cloudflare Access Service Token policy on the Vigrid tunnel hostname (`CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`) in addition to `RETRIEVAL_API_KEY` so unauthenticated internet traffic is dropped at Cloudflare's edge before reaching Vigrid.
3. **Localhost Binding:** Keep `RETRIEVAL_HOST=127.0.0.1` on Vigrid so the FastAPI port is never exposed on the LAN.
4. **Key Rotation:** Rotate `RETRIEVAL_API_KEY` independently of `DRAGNET_API_KEY` if Vigrid logs or `.env` are ever exposed.
