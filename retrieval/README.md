# DRAgNEt Archival Retrieval Service (Windows / Vigrid Deployment Guide)

Deterministic archival retrieval backend for **DRAgNEt** (`https://dragnet.tch.one`). Runs as a **visible console application** on Windows (`Vigrid`) and connects optionally to the DRAgNEt Cloudflare Worker via an authenticated **Cloudflare Tunnel**.

> **Optional dependency:** If Vigrid is offline or `RETRIEVAL_SERVICE_URL` / `RETRIEVAL_API_KEY` are unset on the Worker, all existing DRAgNEt MCP, REST, D1, R2, and static-site features continue operating normally.

---

## 1. Prerequisites on Vigrid (Windows)

- **Python 3.10+** on `PATH` (tested with Python 3.10 on Windows)
- **PowerShell 5.1+** or PowerShell 7+
- Optional: **Tesseract OCR** (`C:\Program Files\Tesseract-OCR\tesseract.exe`) if you want local OCR fallback when an archive does not provide OCR or an embedded PDF text layer. Archive OCR and PyMuPDF PDF text layers work without Tesseract.
- Optional (for remote Worker connectivity): **`cloudflared`** configured with a named Cloudflare Tunnel.

---

## 2. Installation (No Background Services or Scheduled Tasks)

From PowerShell inside the repository root:

```powershell
cd retrieval
.\install.ps1
```

What `install.ps1` does:
1. Creates an isolated virtual environment at `retrieval\.venv`.
2. Installs pinned dependencies (`FastAPI`, `Uvicorn`, `HTTPX`, `PyMuPDF`, `Pillow`, `RapidFuzz`, `Pytest`).
3. Verifies native wheels and SQLite FTS5 support.
4. Seeds `retrieval\config.local.json` (from `config.example.json`) and `retrieval\.env` (from `.env.example`) if not already present. Both files are `.gitignore`d and must **never** be committed to Git.
5. Does **not** install any Windows services or scheduled tasks.

---

## 3. Configuration

### A. Generate a Dedicated Service Secret (`retrieval\.env`)

Use a strong random secret **distinct** from `DRAGNET_API_KEY`:

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

Open `retrieval\.env` and set:

```dotenv
RETRIEVAL_API_KEY=<paste-generated-secret>
RETRIEVAL_HOST=127.0.0.1
RETRIEVAL_PORT=8788
RETRIEVAL_LOG_LEVEL=INFO
# Optional custom cache path (e.g., dedicated data drive on Vigrid):
# RETRIEVAL_CACHE_DIR=D:\dragnet-retrieval-cache
RETRIEVAL_MAX_CACHE_BYTES=2147483648
```

### B. Optional JSON Tuning (`retrieval\config.local.json`)

Edit `retrieval\config.local.json` to customize:
- `cache_dir`: Persistent SQLite + artifact cache location (default: `retrieval\cache`).
- `max_cache_bytes`: Automatic LRU eviction cap (default: `2147483648` = 2 GiB).
- `max_download_bytes`: Per-file remote download cap (default: `52428800` = 50 MiB).
- `provider_rate_limits`: Per-provider requests/second, burst, and concurrency caps.
- `tesseract_cmd`: Explicit path to `tesseract.exe` if not in `PATH`.

---

## 4. Starting the Service (Visible Console)

```powershell
cd retrieval
.\start.ps1
```

Optional overrides:

```powershell
.\start.ps1 -Port 8788 -CacheDir "D:\dragnet-retrieval-cache" -LogLevel INFO
```

Verify locally in another PowerShell window:

```powershell
# Unauthenticated health probe
Invoke-RestMethod http://127.0.0.1:8788/health

# Authenticated status probe
$headers = @{ "X-Retrieval-Token" = "<your-RETRIEVAL_API_KEY>" }
Invoke-RestMethod http://127.0.0.1:8788/v1/status -Headers $headers
```

Press `Ctrl+C` in the console window to shut down cleanly.

---

## 5. Connecting to Cloudflare Worker via Cloudflare Tunnel

1. Keep the retrieval service bound to **`127.0.0.1:8788`** (never expose it directly to the public internet or `0.0.0.0` without tunnel/firewall protection).
2. Create a Cloudflare Tunnel (`cloudflared tunnel create dragnet-vigrid-retrieval`) routing a private hostname (e.g., `https://retrieval.dragnet.tch.one`) to `http://127.0.0.1:8788`.
3. Recommended defense-in-depth: Protect `retrieval.dragnet.tch.one` with a **Cloudflare Access** policy that allows only a Cloudflare Access Service Token (`CF-Access-Client-Id` / `CF-Access-Client-Secret`).
4. When ready to enable on production (only after PR review & approval), set the optional Worker secrets:

```powershell
npx wrangler secret put RETRIEVAL_SERVICE_URL   # e.g. https://retrieval.dragnet.tch.one
npx wrangler secret put RETRIEVAL_API_KEY       # same secret as retrieval\.env
# Optional if Cloudflare Access is enabled on the tunnel hostname:
npx wrangler secret put CF_ACCESS_CLIENT_ID
npx wrangler secret put CF_ACCESS_CLIENT_SECRET
```

---

## 6. Running Automated Tests

```powershell
cd retrieval
.\.venv\Scripts\python.exe -m pytest -v
```

---

## 7. Troubleshooting

| Symptom | Cause & Resolution |
| :--- | :--- |
| `start.ps1` exits with `RETRIEVAL_API_KEY is missing` | Edit `retrieval\.env` and replace the placeholder with a >= 16-character random secret. |
| Worker returns `status: "unconfigured"` | `RETRIEVAL_SERVICE_URL` or `RETRIEVAL_API_KEY` is not set on the Cloudflare Worker. Existing DRAgNEt tools remain unaffected. |
| Worker returns `status: "offline"` (HTTP 530/502) | `start.ps1` or `cloudflared` is not running on Vigrid. Restart the console window and verify `/health`. |
| `access_status: "access_restricted"` on Internet Archive | Item is Controlled Digital Lending (`access-restricted-item: true`). Do not bypass; log it via `request_source_access`. |
| `access_status: "timeout"` on Library of Congress | `loc.gov` occasionally experiences high latency on broad queries. Narrow `date_start`/`date_end` or retry politely. |
| `local_tesseract_available: false` in `/v1/status` | Tesseract is optional. Install Tesseract-OCR for Windows and set `RETRIEVAL_TESSERACT_CMD` only if you need local OCR for scans lacking archive OCR. |
