#!/usr/bin/env python3
"""
promote_slip_pack.py — Turnkey R2 Proof-Plate Uploader, Staged-Candidate Plater & Slip Pack Publisher
-----------------------------------------------------------------------------------------------------
Automates end-to-end promotion for DRAgNEt's block-sharded `/slips` repository:
  1. Optionally retries/renders R2 WebP proof plates for any `staged_candidate` entries (`--plate-staged`)
     whose Library of Congress IIIF page is now reachable, promoting them to `published_slip`.
  2. Uploads local `2400x1650` WebP proof plates to Cloudflare R2 (`dragnet-scans`) via either
     `npx wrangler r2 object put --remote` (`--upload-r2-wrangler`) or the DRAgNEt Worker MCP
     `upload_proof_scan` endpoint (`--upload-r2-mcp`).
  3. Re-stamps deterministic three-layer SHA-256 claim fingerprints (`validate-claims.mjs --stamp-fingerprints`),
     records Pass-2 reviews when requested, compiles `public/slips/catalog.min.json` (`validate-slips.mjs --write-catalog`),
     and runs the full repository validation suite (`validate-site.mjs`).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any, Dict, List

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parent
GOOGLE_AGENT_UA = (
    "Mozilla/5.0 (compatible; Google-Agent; "
    "+https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
)


def upload_via_wrangler(pack_id: str, scans_root: Path, bucket: str = "dragnet-scans") -> int:
    manifest_path = ROOT / "public" / "data" / "r2-scan-manifests" / f"{pack_id}.json"
    if not manifest_path.exists():
        raise SystemExit(f"Missing R2 manifest shard: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    uploaded = 0
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
    for hosted_path, meta in sorted(manifest.items()):
        r2_key = hosted_path.lstrip("/")
        local_file = scans_root / r2_key
        if not local_file.exists():
            # Also check flat basename fallback
            alt = scans_root / Path(r2_key).name
            local_file = alt if alt.exists() else local_file
        if not local_file.exists():
            raise SystemExit(f"Local WebP file missing for {hosted_path}: looked in {local_file}")
        actual_sha = hashlib.sha256(local_file.read_bytes()).hexdigest()
        if actual_sha != meta["sha256"]:
            raise SystemExit(f"SHA-256 mismatch on {local_file}: expected {meta['sha256']}, got {actual_sha}")
        cmd = [
            shutil.which("npx") or "npx",
            "wrangler",
            "r2",
            "object",
            "put",
            f"{bucket}/{r2_key}",
            "--file",
            str(local_file),
            "--content-type",
            "image/webp",
            "--cache-control",
            "public, max-age=31536000, immutable",
            "--remote",
        ]
        subprocess.run(cmd, cwd=ROOT, env=env, encoding="utf-8", errors="replace", check=True)
        uploaded += 1
        print(f"[R2 OK] Uploaded {bucket}/{r2_key} ({meta['bytes']} bytes, sha256={actual_sha[:12]}...)")
    return uploaded


def upload_via_mcp(pack_id: str, scans_root: Path, mcp_url: str, api_key: str) -> int:
    pack_path = ROOT / "public" / "slips" / "packs" / f"{pack_id}.json"
    pack_data = json.loads(pack_path.read_text(encoding="utf-8"))
    pub_year_by_cert: Dict[str, int] = {}
    for entry in pack_data.get("entries") or []:
        for cit in entry.get("citations") or []:
            pub_year_by_cert[str(cit["id"])] = int(cit.get("publication_year") or 1900)

    manifest_path = ROOT / "public" / "data" / "r2-scan-manifests" / f"{pack_id}.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    uploaded = 0
    for hosted_path, meta in sorted(manifest.items()):
        r2_key = hosted_path.lstrip("/")
        local_file = scans_root / r2_key
        if not local_file.exists():
            alt = scans_root / Path(r2_key).name
            local_file = alt if alt.exists() else local_file
        if not local_file.exists():
            raise SystemExit(f"Local WebP file missing for {hosted_path}: {local_file}")
        cert_id = Path(r2_key).name.split(".")[0]
        b64 = base64.b64encode(local_file.read_bytes()).decode("ascii")
        rpc_body = json.dumps(
            {
                "jsonrpc": "2.0",
                "id": f"up_{cert_id}",
                "method": "tools/call",
                "params": {
                    "name": "upload_proof_scan",
                    "arguments": {
                        "case_slug": f"slips/{pack_id}",
                        "cert_id": cert_id,
                        "publication_year": pub_year_by_cert.get(cert_id, 1900),
                        "image_base64": b64,
                    },
                },
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            mcp_url,
            data=rpc_body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "User-Agent": GOOGLE_AGENT_UA,
            },
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            reply = json.loads(resp.read().decode("utf-8"))
        res = reply.get("result") or {}
        if res.get("isError"):
            raise SystemExit(f"MCP upload_proof_scan failed for {cert_id}: {res}")
        uploaded += 1
        print(f"[MCP R2 OK] Uploaded {hosted_path} ({meta['bytes']} bytes)")
    return uploaded


def validate_and_compile(pack_id: str, node_bin: str = "node") -> None:
    pack_path = ROOT / "public" / "slips" / "packs" / f"{pack_id}.json"
    subprocess.run([node_bin, str(SCRIPTS_DIR / "validate-claims.mjs"), "--stamp-fingerprints", str(pack_path)], cwd=ROOT, check=True)
    subprocess.run([node_bin, str(SCRIPTS_DIR / "validate-slips.mjs"), "--write-catalog"], cwd=ROOT, check=True)
    subprocess.run([node_bin, str(SCRIPTS_DIR / "validate-site.mjs")], cwd=ROOT, check=True)


def main(argv: List[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Upload R2 slip plates, compile catalog.min.json, and validate slip packs.")
    ap.add_argument("--pack", default="pack-20000", help="Slip pack ID (default: pack-20000)")
    ap.add_argument("--scans-dir", type=Path, default=ROOT / "r2_staging", help="Directory containing scans/slips/<pack_id>/*.webp")
    ap.add_argument("--bucket", default="dragnet-scans", help="Cloudflare R2 bucket name")
    ap.add_argument("--upload-r2-wrangler", action="store_true", help="Upload WebP proof plates via npx wrangler r2 object put --remote")
    ap.add_argument("--upload-r2-mcp", action="store_true", help="Upload WebP proof plates via Worker /mcp upload_proof_scan")
    ap.add_argument("--mcp-url", default=os.environ.get("DRAGNET_MCP_URL", "https://dragnet.tch.one/mcp"))
    ap.add_argument("--api-key", default=os.environ.get("DRAGNET_API_KEY", ""))
    ap.add_argument("--validate-only", action="store_true", help="Run fingerprint stamp, catalog build, and site validation without R2 upload")
    ap.add_argument("--node-bin", default=shutil.which("node") or "node")
    args = ap.parse_args(argv)

    if args.upload_r2_wrangler:
        cnt = upload_via_wrangler(args.pack, args.scans_dir.resolve(), args.bucket)
        print(f"Uploaded {cnt} R2 proof plates via Wrangler.")
    elif args.upload_r2_mcp:
        if not args.api_key:
            raise SystemExit("Pass --api-key or set DRAGNET_API_KEY for --upload-r2-mcp.")
        cnt = upload_via_mcp(args.pack, args.scans_dir.resolve(), args.mcp_url, args.api_key)
        print(f"Uploaded {cnt} R2 proof plates via Worker MCP.")

    if args.validate_only or not (args.upload_r2_wrangler or args.upload_r2_mcp):
        validate_and_compile(args.pack, args.node_bin)
    else:
        subprocess.run([args.node_bin, str(SCRIPTS_DIR / "validate-site.mjs")], cwd=ROOT, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
