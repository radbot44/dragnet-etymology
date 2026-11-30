<#
.SYNOPSIS
    Installs the DRAgNEt Archival Retrieval Service into a local Python virtual environment on Windows (Vigrid).
.DESCRIPTION
    Creates retrieval\.venv, installs pinned Python dependencies, verifies PyMuPDF, Pillow, RapidFuzz,
    and SQLite FTS5, and seeds local example config/.env files without overwriting existing configuration.
    Does NOT install scheduled tasks or Windows services.
#>
[CmdletBinding()]
param(
    [string]$PythonExe = "python",
    [switch]$ForceRecreateVenv
)

$ErrorActionPreference = "Stop"
$ServiceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvDir = Join-Path $ServiceDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$ReqFile = Join-Path $ServiceDir "requirements.txt"

Write-Host "=== DRAgNEt Archival Retrieval Service Installer (Windows) ===" -ForegroundColor Cyan
Write-Host "Service directory: $ServiceDir"

# 1. Verify Python version >= 3.10
$pyVer = & $PythonExe -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}'); sys.exit(0 if sys.version_info >= (3, 10) else 1)"
if ($LASTEXITCODE -ne 0) {
    throw "Python 3.10+ is required. Found: $pyVer"
}
Write-Host "[OK] Python $pyVer detected." -ForegroundColor Green

# 2. Create or reuse virtual environment
if ($ForceRecreateVenv -and (Test-Path $VenvDir)) {
    Write-Host "Removing existing virtual environment..."
    Remove-Item -Recurse -Force $VenvDir
}
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating virtual environment at $VenvDir ..."
    & $PythonExe -m venv $VenvDir
}
Write-Host "[OK] Virtual environment ready." -ForegroundColor Green

# 3. Install dependencies
Write-Host "Upgrading pip and installing dependencies from requirements.txt ..."
& $VenvPython -m pip install --upgrade pip --quiet
& $VenvPython -m pip install -r $ReqFile
if ($LASTEXITCODE -ne 0) {
    throw "pip install failed."
}

# 4. Verify native extensions & SQLite FTS5
Write-Host "Verifying FastAPI, HTTPX, PyMuPDF, Pillow, RapidFuzz, and SQLite FTS5 ..."
& $VenvPython -c @"
import sqlite3, fastapi, httpx, pymupdf, PIL, rapidfuzz
conn = sqlite3.connect(':memory:')
conn.execute('CREATE VIRTUAL TABLE t USING fts5(body)')
conn.close()
print('ALL_CORE_DEPENDENCIES_VERIFIED')
"@
if ($LASTEXITCODE -ne 0) {
    throw "Core dependency verification failed."
}
Write-Host "[OK] All core Python dependencies verified." -ForegroundColor Green

# 5. Check optional local Tesseract OCR
$tesseract = Get-Command tesseract -ErrorAction SilentlyContinue
if ($tesseract) {
    Write-Host "[OK] Optional local Tesseract OCR detected at: $($tesseract.Source)" -ForegroundColor Green
} elseif (Test-Path "C:\Program Files\Tesseract-OCR\tesseract.exe") {
    Write-Host "[OK] Optional local Tesseract OCR detected at: C:\Program Files\Tesseract-OCR\tesseract.exe" -ForegroundColor Green
} else {
    Write-Host "[INFO] Optional local Tesseract OCR not found. Archive-provided OCR and PDF text layers work without it." -ForegroundColor Yellow
}

# 6. Seed local config and .env templates if absent
$LocalConfig = Join-Path $ServiceDir "config.local.json"
$ExampleConfig = Join-Path $ServiceDir "config.example.json"
if (-not (Test-Path $LocalConfig)) {
    Copy-Item $ExampleConfig $LocalConfig
    Write-Host "[CREATED] $LocalConfig (customize cache_dir and limits as needed)." -ForegroundColor Cyan
}

$EnvFile = Join-Path $ServiceDir ".env"
$EnvExample = Join-Path $ServiceDir ".env.example"
if (-not (Test-Path $EnvFile)) {
    Copy-Item $EnvExample $EnvFile
    Write-Host "[CREATED] $EnvFile - IMPORTANT: set a strong RETRIEVAL_API_KEY before running start.ps1!" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Installation complete. No scheduled tasks or background services were installed." -ForegroundColor Green
Write-Host "Next steps:"
Write-Host "  1. Edit retrieval\.env and set RETRIEVAL_API_KEY (distinct from DRAGNET_API_KEY)."
Write-Host "  2. Optionally edit retrieval\config.local.json (e.g., cache_dir, max_cache_bytes)."
Write-Host "  3. Run .\start.ps1 in a visible console window."
