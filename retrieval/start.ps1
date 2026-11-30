<#
.SYNOPSIS
    Starts the DRAgNEt Archival Retrieval Service as a visible console application on Windows (Vigrid).
.DESCRIPTION
    Loads retrieval\.env (if present), verifies RETRIEVAL_API_KEY is configured, and starts Uvicorn
    with visible console logging on the configured host and port (default 127.0.0.1:8788).
#>
[CmdletBinding()]
param(
    [string]$BindHost = "",
    [int]$Port = 0,
    [string]$CacheDir = "",
    [string]$LogLevel = ""
)

$ErrorActionPreference = "Stop"
$ServiceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvPython = Join-Path $ServiceDir ".venv\Scripts\python.exe"
$EnvFile = Join-Path $ServiceDir ".env"

if (-not (Test-Path $VenvPython)) {
    throw "Virtual environment not found at $VenvPython. Run .\install.ps1 first."
}

# Load retrieval/.env into process environment without overriding already-set variables
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $k = $parts[0].Trim()
            $v = $parts[1].Trim().Trim('"').Trim("'")
            if ($k -and -not [Environment]::GetEnvironmentVariable($k, "Process")) {
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }
}

if ($BindHost) { $env:RETRIEVAL_HOST = $BindHost }
if ($Port -gt 0) { $env:RETRIEVAL_PORT = "$Port" }
if ($CacheDir) { $env:RETRIEVAL_CACHE_DIR = $CacheDir }
if ($LogLevel) { $env:RETRIEVAL_LOG_LEVEL = $LogLevel }

$apiKey = $env:RETRIEVAL_API_KEY
if (-not $apiKey -or $apiKey -like "replace-with-*" -or $apiKey.Length -lt 16) {
    Write-Host "[ERROR] RETRIEVAL_API_KEY is missing or uses the placeholder value." -ForegroundColor Red
    Write-Host "Set a strong random secret (>= 16 chars) in retrieval\.env or your environment before starting." -ForegroundColor Yellow
    Write-Host "Example PowerShell generator:" -ForegroundColor Cyan
    Write-Host '  [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))'
    exit 1
}

$effectiveHost = if ($env:RETRIEVAL_HOST) { $env:RETRIEVAL_HOST } else { "127.0.0.1" }
$effectivePort = if ($env:RETRIEVAL_PORT) { [int]$env:RETRIEVAL_PORT } else { 8788 }
$effectiveLog = if ($env:RETRIEVAL_LOG_LEVEL) { $env:RETRIEVAL_LOG_LEVEL.ToLower() } else { "info" }

Write-Host "=== Starting DRAgNEt Archival Retrieval Service (Visible Console) ===" -ForegroundColor Cyan
Write-Host "Listen URL : http://${effectiveHost}:${effectivePort}"
Write-Host "Health URL : http://${effectiveHost}:${effectivePort}/health"
Write-Host "Cache Dir  : $(if ($env:RETRIEVAL_CACHE_DIR) { $env:RETRIEVAL_CACHE_DIR } else { Join-Path $ServiceDir 'cache' })"
Write-Host "Press Ctrl+C to stop cleanly." -ForegroundColor Yellow
Write-Host ""

Push-Location $ServiceDir
try {
    & $VenvPython -m uvicorn app.main:app `
        --host $effectiveHost `
        --port $effectivePort `
        --log-level $effectiveLog
} finally {
    Pop-Location
}
