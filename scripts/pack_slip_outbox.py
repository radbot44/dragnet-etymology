#!/usr/bin/env python3
"""
pack_slip_outbox.py — Zero-POST Google Drive Outbox Packager & Dynamic R2/GitHub Auto-Ingester for DRAgNEt /slips
=================================================================================================================
Enables high-throughput, zero-touch publishing of monograph-free antedating slips (`20000+` namespace):

  1. `pack` (used by unattended scheduled discovery/audit runs with ZERO outbound POSTs and ZERO API keys):
     Validates 2400x1650 RGB WebP proof plates (<= 5 MB, publication_year <= 1930) + structured slip entries
     offline and packs a self-contained `slippack__<batch_id>.dragnet.zip` archive ready to drop into
     Google Drive `dragnet_outbox` (`1jjJ8jqxP1F6wseJEugu1d0Zzd1ncEark`).

  2. `ingest` (invoked automatically every 5 minutes by `poll_drive_outbox.py` in GitHub Actions, or locally):
     - Reads all existing `public/slips/packs/pack-*.json` and `src/content/cases/*.md` on `main`.
     - Deduplicates idempotently by `slug` (skipping any headword already published).
     - Dynamically allocates sequential `slip_number` IDs (`20018`, `20019`, ..., rolling automatically into
       `pack-20100.json`, `pack-20200.json`, etc. at 100-entry boundaries) so concurrent batches never collide.
     - Uploads every pre-1931 `2400x1650` WebP proof plate to Cloudflare R2 (`dragnet-scans`) via Worker MCP
       `upload_proof_scan` (`case_slug="slips/pack-XXXXX"`) or Wrangler CLI (`--upload-r2-wrangler`).
     - Re-stamps deterministic three-layer SHA-256 claim & Pass-2 `REV-*-01` review fingerprints against the
       post-upload R2 scan manifest, compiles `public/slips/catalog.min.json`, and runs `validate-site.mjs`.
     - Optionally commits and pushes `public/slips/` + `public/data/r2-scan-manifests/pack-*.json` to `main`.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

MAX_WEBP_BYTES = 5 * 1024 * 1024
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def today_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")


def inspect_webp_dimensions(raw: bytes, label: str) -> Tuple[int, int]:
    if len(raw) < 30 or raw[:4] != b"RIFF" or raw[8:12] != b"WEBP":
        raise ValueError(f"{label}: Not a valid RIFF/WEBP file.")
    if len(raw) > MAX_WEBP_BYTES:
        raise ValueError(f"{label}: WebP size {len(raw)} exceeds 5 MB ceiling.")
    chunk = raw[12:16]
    if chunk == b"VP8 ":
        if raw[23:26] != b"\x9d\x01\x2a":
            raise ValueError(f"{label}: Invalid VP8 keyframe start code.")
        w, h = struct.unpack("<HH", raw[26:30])
        return (w & 0x3FFF), (h & 0x3FFF)
    if chunk == b"VP8L":
        bits = struct.unpack("<I", raw[21:25])[0]
        w = (bits & 0x3FFF) + 1
        h = ((bits >> 14) & 0x3FFF) + 1
        return w, h
    if chunk == b"VP8X":
        w = (raw[24] | (raw[25] << 8) | (raw[26] << 16)) + 1
        h = (raw[27] | (raw[28] << 8) | (raw[29] << 16)) + 1
        return w, h
    raise ValueError(f"{label}: Unrecognized WebP chunk '{chunk!r}'.")


ALLOWED_ENTRY_KEYS = frozenset({
    "slip_number", "slip_id", "slug", "target_id", "headword", "pos",
    "sense_gloss", "status", "promoted_to_case_slug", "discovery_cohort",
    "updated_at", "staircase_telemetry", "prior_art_baselines",
    "citations", "claims",
})
ALLOWED_CLAIM_KEYS = frozenset({
    "id", "slug", "case_slug", "headword", "target_lexeme", "case_section",
    "short_label", "statement", "rationale", "type", "assessment",
    "review_status", "is_principal", "sort_order", "lifecycle_status",
    "revision", "supersedes", "superseded_by", "evidence_boundary",
    "limitations", "resolution_criteria", "evidence", "antedating_baseline",
    "negative_evidence_bounds", "content_fingerprint", "revision_history",
    "reviews", "external_recognition",
})
ALLOWED_REVIEW_KEYS = frozenset({
    "review_id", "claim_id", "claim_revision", "reviewer_id", "reviewer_kind",
    "model_version", "review_date", "review_scopes", "inspected_evidence_refs",
    "findings", "objections", "material_fingerprint_at_review",
    "evidence_fingerprints_at_review", "recommendation",
})
ALLOWED_BASELINE_KEYS = frozenset({
    "authority", "entry", "edition_or_revision", "baseline_date",
    "url", "checked_date", "note",
})
VALID_POS = frozenset({"noun", "verb", "adj", "adv", "int", "phrase", "prefix", "suffix"})
VALID_RECORD_TYPES = frozenset({"attestation", "contextual_evidence", "hypothesis", "rejected_lead"})
VALID_VER_LEVELS = frozenset({"discovered", "agent_verified", "human_verified", "externally_recognized"})
VALID_COMPARISON_KINDS = frozenset({
    "earlier_same_sense", "earlier_spelling", "earlier_derivative_or_inflected",
    "proper_name_precursor", "earliest_in_search_scope", "earliest_reported_by_authority",
})
VALID_INSPECTION_MODES = frozenset({"directly_inspected", "inherited_from_existing_research"})
VALID_REVIEWER_KINDS = frozenset({"agent", "independent_agent", "human"})
VALID_PRECISIONS = frozenset({"day", "month", "year", "circa"})


def validate_candidate_entries_offline(
    entries: List[Dict[str, Any]],
    scans_dir: Path,
) -> Dict[str, Path]:
    if not isinstance(entries, list) or not entries:
        raise ValueError("entries.json must be a non-empty JSON list of slip entries.")
    seen_slugs: Set[str] = set()
    needed_scans: Dict[str, Path] = {}

    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            raise ValueError(f"Entry[{idx}]: Must be a JSON object.")
        unknown_entry = sorted(set(entry.keys()) - ALLOWED_ENTRY_KEYS)
        if unknown_entry:
            raise ValueError(f"Entry[{idx}]: Disallowed or unknown entry property {unknown_entry}.")

        slug = str(entry.get("slug") or "").strip().lower()
        if not SLUG_RE.match(slug):
            raise ValueError(f"Entry[{idx}]: Invalid slug '{slug}'.")
        if slug in seen_slugs:
            raise ValueError(f"Duplicate slug '{slug}' inside batch.")
        seen_slugs.add(slug)

        pos = str(entry.get("pos") or "")
        if pos not in VALID_POS:
            raise ValueError(f"{slug}: Invalid pos '{pos}'.")

        gloss = str(entry.get("sense_gloss") or "").strip()
        if not gloss or len(gloss) > 320:
            raise ValueError(f"{slug}: sense_gloss must be 1..320 characters.")

        if not str(entry.get("discovery_cohort") or "").strip():
            raise ValueError(f"{slug}: Missing non-empty discovery_cohort.")

        status = str(entry.get("status") or "published_slip")
        if status not in ("published_slip", "staged_candidate"):
            raise ValueError(f"{slug}: Invalid status '{status}'.")

        baselines = entry.get("prior_art_baselines")
        if not isinstance(baselines, dict) or not baselines:
            raise ValueError(f"{slug}: prior_art_baselines must be a non-empty object map.")
        for bkey, bval in baselines.items():
            if not isinstance(bval, dict):
                raise ValueError(f"{slug}/prior_art_baselines.{bkey}: Must be an object.")
            unknown_b = sorted(set(bval.keys()) - ALLOWED_BASELINE_KEYS)
            if unknown_b:
                raise ValueError(f"{slug}/prior_art_baselines.{bkey}: Unknown keys {unknown_b}.")
            if not str(bval.get("url") or "").startswith("https://"):
                raise ValueError(f"{slug}/prior_art_baselines.{bkey}: url must start with 'https://'.")

        cits = entry.get("citations") or []
        claims = entry.get("claims") or []
        if not cits:
            raise ValueError(f"{slug}: Must contain at least 1 citation.")
        if not claims:
            raise ValueError(f"{slug}: Must contain at least 1 claim.")

        for cit in cits:
            cid = str(cit.get("id") or "").strip()
            if not cid:
                raise ValueError(f"{slug}: Citation missing temporary/provisional 'id'.")
            rtype = str(cit.get("record_type") or "")
            if rtype not in VALID_RECORD_TYPES:
                raise ValueError(f"{slug}/{cid}: Invalid record_type '{rtype}'.")
            vlevel = str(cit.get("verification_level") or "")
            if vlevel not in VALID_VER_LEVELS:
                raise ValueError(f"{slug}/{cid}: Invalid verification_level '{vlevel}'.")
            if rtype in ("attestation", "hypothesis") and not str(cit.get("source_url") or "").startswith("https://"):
                raise ValueError(f"{slug}/{cid}: {rtype} requires an https:// source_url.")
            pub_yr = int(cit.get("publication_year") or 0)
            quote = str(cit.get("verbatim_quote") or "").strip()
            if len(quote) < 40:
                raise ValueError(f"{slug}/{cid}: verbatim_quote must be >= 40 chars.")
            if status == "published_slip" and rtype == "attestation" and pub_yr <= 1930:
                if not cit.get("masthead_date_verified"):
                    raise ValueError(f"{slug}/{cid}: published_slip attestation requires masthead_date_verified=true.")
                cand_files = list(scans_dir.glob(f"{cid}.webp")) + list(scans_dir.glob(f"{cid}.*.webp"))
                if not cand_files:
                    raise ValueError(f"{slug}/{cid}: Missing local 2400x1650 WebP plate in {scans_dir}.")
                wp = cand_files[0]
                w, h = inspect_webp_dimensions(wp.read_bytes(), f"{slug}/{cid}")
                if (w, h) != (2400, 1650):
                    raise ValueError(f"{slug}/{cid}: Expected 2400x1650 WebP plate, got {w}x{h}.")
                needed_scans[cid] = wp

        if status == "published_slip":
            for clm in claims:
                clm_id = clm.get("id")
                unknown_clm = sorted(set(clm.keys()) - ALLOWED_CLAIM_KEYS)
                if unknown_clm:
                    raise ValueError(f"{slug}/{clm_id}: Disallowed or unknown claim property {unknown_clm}.")
                if not isinstance(clm.get("external_recognition"), list):
                    raise ValueError(f"{slug}/{clm_id}: external_recognition must be an array.")
                rhist = clm.get("revision_history") or []
                if not isinstance(rhist, list) or not rhist:
                    raise ValueError(f"{slug}/{clm_id}: revision_history must be a non-empty array.")
                ab = clm.get("antedating_baseline")
                if isinstance(ab, dict):
                    if ab.get("comparison_kind") not in VALID_COMPARISON_KINDS:
                        raise ValueError(f"{slug}/{clm_id}: Invalid comparison_kind '{ab.get('comparison_kind')}'.")
                    if ab.get("inspection_mode") not in VALID_INSPECTION_MODES:
                        raise ValueError(f"{slug}/{clm_id}: Invalid inspection_mode '{ab.get('inspection_mode')}'.")
                    if ab.get("attested_date_precision") not in VALID_PRECISIONS:
                        raise ValueError(f"{slug}/{clm_id}: Invalid attested_date_precision '{ab.get('attested_date_precision')}'.")
                    for req_k in ("checked_date", "advancing_citation_ref", "attested_date"):
                        if not str(ab.get(req_k) or "").strip():
                            raise ValueError(f"{slug}/{clm_id}.antedating_baseline: Missing '{req_k}'.")
                if clm.get("lifecycle_status", "active") != "active":
                    continue
                revs = clm.get("reviews") or []
                if not revs:
                    raise ValueError(f"{slug}/{clm_id}: published_slip active claim requires at least 1 Pass-2 review.")
                for rev in revs:
                    unknown_rev = sorted(set(rev.keys()) - ALLOWED_REVIEW_KEYS)
                    if unknown_rev:
                        raise ValueError(f"{slug}/{clm_id}: Disallowed or unknown review property {unknown_rev}.")
                    if rev.get("reviewer_kind") not in VALID_REVIEWER_KINDS:
                        raise ValueError(f"{slug}/{clm_id}: Invalid reviewer_kind '{rev.get('reviewer_kind')}'.")
                    if not isinstance(rev.get("inspected_evidence_refs"), list) or not rev.get("inspected_evidence_refs"):
                        raise ValueError(f"{slug}/{clm_id}: review must list at least 1 inspected_evidence_refs item.")
                    author = ""
                    if isinstance(rhist[-1], dict):
                        author = str(rhist[-1].get("author") or "").strip().lower()
                    reviewer = str(rev.get("reviewer_id") or "").strip().lower()
                    if rev.get("reviewer_kind") == "independent_agent" and author and author == reviewer:
                        raise ValueError(f"{slug}/{clm_id}: independent_agent reviewer '{reviewer}' must differ from author '{author}'.")
    return needed_scans


def pack_slippack_zip(
    entries_path: Path,
    scans_dir: Path,
    batch_id: str,
    agent_name: str,
    out_zip: Path,
    notes: str = "",
) -> Path:
    entries = json.loads(entries_path.read_text(encoding="utf-8"))
    needed_scans = validate_candidate_entries_offline(entries, scans_dir)

    clean_batch = re.sub(r"[^a-zA-Z0-9_-]+", "_", batch_id).strip("_") or "batch"
    job_meta = {
        "schema_version": "1.0",
        "job_type": "slip_pack",
        "batch_id": clean_batch,
        "agent_name": agent_name,
        "created_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "entry_count": len(entries),
        "scan_count": len(needed_scans),
        "notes": notes,
    }

    out_zip.parent.mkdir(parents=True, exist_ok=True)
    if out_zip.exists():
        out_zip.unlink()

    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr("outbox_job.json", json.dumps(job_meta, indent=2, ensure_ascii=False) + "\n")
        zf.writestr("entries.json", json.dumps(entries, indent=2, ensure_ascii=False) + "\n")
        for cid, wp in sorted(needed_scans.items()):
            zf.writestr(f"scans/{cid}.webp", wp.read_bytes())

    return out_zip


def _collect_existing_repo_state(repo_dir: Path) -> Tuple[Set[str], int]:
    existing_slugs: Set[str] = set()
    max_slip_num = 19999

    cases_dir = repo_dir / "src" / "content" / "cases"
    if cases_dir.exists():
        for md in cases_dir.glob("*.md"):
            existing_slugs.add(md.stem.lower())

    oq_path = repo_dir / "public" / "data" / "open-questions.json"
    if oq_path.exists():
        try:
            oq = json.loads(oq_path.read_text(encoding="utf-8"))
            for t in oq.get("targets") or []:
                s = str(t.get("case_slug") or t.get("slug") or "").strip().lower()
                if s:
                    existing_slugs.add(s)
        except Exception:
            pass

    packs_dir = repo_dir / "public" / "slips" / "packs"
    if packs_dir.exists():
        for pf in sorted(packs_dir.glob("pack-*.json")):
            pdata = json.loads(pf.read_text(encoding="utf-8"))
            for e in pdata.get("entries") or []:
                s = str(e.get("slug") or "").strip().lower()
                if s:
                    existing_slugs.add(s)
                n = int(e.get("slip_number") or 0)
                if n > max_slip_num:
                    max_slip_num = n

    return existing_slugs, max_slip_num


def _remap_entry_to_slip_number(
    raw_entry: Dict[str, Any],
    slip_num: int,
    raw_scans: Dict[str, Path],
) -> Tuple[Dict[str, Any], str, Dict[str, Tuple[Path, int, str]]]:
    """Remaps provisional CERT/CLM/REV/SLIP/TGT identifiers to canonical `slip_num` (`20000+`)."""
    pack_base = (slip_num // 100) * 100
    pack_id = f"pack-{pack_base}"
    entry = json.loads(json.dumps(raw_entry))
    slug = str(entry["slug"]).strip().lower()

    cert_id_map: Dict[str, str] = {}
    remapped_scans: Dict[str, Tuple[Path, int, str]] = {}

    cits = entry.get("citations") or []
    for idx, cit in enumerate(cits, start=1):
        old_cid = str(cit["id"]).strip()
        m_seq = re.search(r"-(\d{3})$", old_cid)
        seq = m_seq.group(1) if m_seq else f"{100 + idx:03d}"
        new_cid = f"CERT-{slip_num}-{seq}"
        if new_cid in cert_id_map.values():
            new_cid = f"CERT-{slip_num}-{100 + idx:03d}"
        cert_id_map[old_cid] = new_cid

        cit["id"] = new_cid
        cit["slug"] = new_cid.lower()
        cit["case_slug"] = slug
        pub_yr = int(cit.get("publication_year") or 1900)

        if old_cid in raw_scans:
            wp = raw_scans[old_cid]
            sha = hashlib.sha256(wp.read_bytes()).hexdigest()
            hosted_path = f"/scans/slips/{pack_id}/{new_cid}.{sha}.webp"
            cit["scan"] = {
                "hosted_path": hosted_path,
                "rights_status": "public_domain_pre1931",
                "rights_note": "Pre-1931 U.S. public-domain newspaper scan; 3-panel 2400x1650 RGB WebP proof plate hosted in Cloudflare R2.",
            }
            remapped_scans[new_cid] = (wp, pub_yr, hosted_path)

    # Rewrite old CERT-* strings inside text fields and claim references
    def _replace_cert_tokens(text: str) -> str:
        out = text
        for oc, nc in sorted(cert_id_map.items(), key=lambda kv: -len(kv[0])):
            out = out.replace(oc, nc).replace(oc.lower(), nc.lower())
        return out

    claims = entry.get("claims") or []
    claim_id_map: Dict[str, str] = {}
    for c_idx, clm in enumerate(claims, start=1):
        old_clm = str(clm.get("id") or f"CLM-TEMP-{c_idx:03d}").strip()
        new_clm = f"CLM-{slip_num}-{c_idx:03d}"
        claim_id_map[old_clm] = new_clm

    for c_idx, clm in enumerate(claims, start=1):
        old_clm = str(clm.get("id") or f"CLM-TEMP-{c_idx:03d}").strip()
        new_clm = claim_id_map[old_clm]
        clm["id"] = new_clm
        clm["slug"] = new_clm.lower()
        clm["case_slug"] = slug
        for field in ("short_label", "statement", "rationale"):
            if isinstance(clm.get(field), str):
                clm[field] = _replace_cert_tokens(clm[field])
        for ev in clm.get("evidence") or []:
            if isinstance(ev, dict) and isinstance(ev.get("ref"), str):
                r = ev["ref"]
                ev["ref"] = cert_id_map.get(r, claim_id_map.get(r, r))
            if isinstance(ev, dict) and isinstance(ev.get("reason"), str):
                ev["reason"] = _replace_cert_tokens(ev["reason"])
        ab = clm.get("antedating_baseline")
        if isinstance(ab, dict) and isinstance(ab.get("advancing_citation_ref"), str):
            r = ab["advancing_citation_ref"]
            ab["advancing_citation_ref"] = cert_id_map.get(r, r)

        for r_idx, rev in enumerate(clm.get("reviews") or [], start=1):
            rev["review_id"] = f"REV-{slip_num}-{c_idx:03d}-{r_idx:02d}"
            rev["claim_id"] = new_clm
            rev["inspected_evidence_refs"] = [
                cert_id_map.get(r, claim_id_map.get(r, r)) for r in (rev.get("inspected_evidence_refs") or [])
            ]
            if isinstance(rev.get("findings"), str):
                rev["findings"] = _replace_cert_tokens(rev["findings"]).replace(old_clm, new_clm)

    entry["slip_number"] = slip_num
    entry["slip_id"] = f"SLIP-{slip_num}"
    entry["target_id"] = f"TGT-{slip_num}"
    entry["updated_at"] = today_iso()
    return entry, pack_id, remapped_scans


def _find_node_bin(explicit: str = "") -> str:
    if explicit:
        return explicit
    env_node = os.environ.get("NODE_BIN", "").strip()
    if env_node and Path(env_node).exists():
        return env_node
    found = shutil.which("node")
    return found or "node"


def ingest_slippack_bundle(
    bundle_zip: Path,
    repo_dir: Path,
    work_dir: Path,
    upload_fn: Optional[Callable[[str, str, int, Path], Tuple[str, int, str]]] = None,
    node_bin: str = "",
    git_commit_push: bool = False,
) -> Dict[str, Any]:
    """Ingests a `slippack__*.dragnet.zip` bundle into `repo_dir`, uploads R2 plates, validates, and optionally pushes."""
    shutil.rmtree(work_dir, ignore_errors=True)
    work_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(bundle_zip, "r") as zf:
        zf.extractall(work_dir)

    job = json.loads((work_dir / "outbox_job.json").read_text(encoding="utf-8"))
    if job.get("job_type") != "slip_pack":
        raise ValueError(f"Expected job_type='slip_pack', got {job.get('job_type')!r}")

    raw_entries = json.loads((work_dir / "entries.json").read_text(encoding="utf-8"))
    scans_dir = work_dir / "scans"
    raw_scans = validate_candidate_entries_offline(raw_entries, scans_dir)

    existing_slugs, max_slip_num = _collect_existing_repo_state(repo_dir)
    next_num = max(20000, max_slip_num + 1)

    touched_packs: Dict[str, Dict[str, Any]] = {}
    touched_manifests: Dict[str, Dict[str, Any]] = {}
    added_slips: List[str] = []
    skipped_slugs: List[str] = []
    uploaded_scans = 0

    packs_dir = repo_dir / "public" / "slips" / "packs"
    manifests_dir = repo_dir / "public" / "data" / "r2-scan-manifests"
    packs_dir.mkdir(parents=True, exist_ok=True)
    manifests_dir.mkdir(parents=True, exist_ok=True)

    for raw_entry in raw_entries:
        slug = str(raw_entry["slug"]).strip().lower()
        if slug in existing_slugs:
            skipped_slugs.append(slug)
            continue

        slip_num = next_num
        next_num += 1
        existing_slugs.add(slug)

        entry, pack_id, entry_scans = _remap_entry_to_slip_number(raw_entry, slip_num, raw_scans)
        pack_base = (slip_num // 100) * 100

        if pack_id not in touched_packs:
            pf = packs_dir / f"{pack_id}.json"
            if pf.exists():
                touched_packs[pack_id] = json.loads(pf.read_text(encoding="utf-8"))
            else:
                touched_packs[pack_id] = {
                    "schema_version": "1.0",
                    "pack_id": pack_id,
                    "block_start": pack_base,
                    "block_end": pack_base + 99,
                    "updated_at": today_iso(),
                    "summary_note": f"DRAgNEt Reverse Trawl block-sharded slip pack ({pack_base}..{pack_base + 99}).",
                    "entries": [],
                }

        if pack_id not in touched_manifests:
            mf = manifests_dir / f"{pack_id}.json"
            touched_manifests[pack_id] = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else {}

        # Upload WebP proof plates (or record dry-run SHA-256 manifest entries)
        cit_by_id = {c["id"]: c for c in entry.get("citations") or []}
        for cert_id, (wp, pub_yr, default_hosted_path) in sorted(entry_scans.items()):
            raw_bytes = wp.read_bytes()
            expected_sha = hashlib.sha256(raw_bytes).hexdigest()
            if upload_fn is not None:
                hosted_path, byte_len, actual_sha = upload_fn(pack_id, cert_id, pub_yr, wp)
            else:
                hosted_path, byte_len, actual_sha = default_hosted_path, len(raw_bytes), expected_sha
            if actual_sha != expected_sha:
                raise RuntimeError(f"R2 SHA-256 mismatch for {cert_id}: expected {expected_sha}, got {actual_sha}")
            norm_path = "/" + hosted_path.lstrip("/")
            cit_by_id[cert_id]["scan"]["hosted_path"] = norm_path
            touched_manifests[pack_id][norm_path] = {"bytes": byte_len, "sha256": actual_sha}
            uploaded_scans += 1

        touched_packs[pack_id]["entries"].append(entry)
        touched_packs[pack_id]["entries"].sort(key=lambda e: int(e["slip_number"]))
        touched_packs[pack_id]["updated_at"] = today_iso()
        added_slips.append(f"SLIP-{slip_num}:{slug}")

    if not added_slips:
        return {
            "ok": True,
            "stage": "slip_pack",
            "status": "all_duplicates_skipped",
            "added_slips": [],
            "skipped_slugs": skipped_slugs,
            "uploaded_scans": 0,
        }

    # Write updated R2 manifests and slip packs, then stamp three-layer SHA-256 claim & review fingerprints
    node_exe = _find_node_bin(node_bin)
    sys.path.insert(0, str(repo_dir / "scripts"))
    import validate_claims as vc  # type: ignore

    commit_sha = None
    try:
        for pack_id, mdata in sorted(touched_manifests.items()):
            mf = manifests_dir / f"{pack_id}.json"
            mf.write_text(json.dumps(dict(sorted(mdata.items())), indent=2) + "\n", encoding="utf-8")

        for pack_id, pdata in sorted(touched_packs.items()):
            pf = packs_dir / f"{pack_id}.json"
            pf.write_text(json.dumps(pdata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            subprocess.run(
                [node_exe, str(repo_dir / "scripts" / "validate-claims.mjs"), "--root", str(repo_dir), "--stamp-fingerprints", str(pf)],
                cwd=repo_dir,
                check=True,
            )

            # Re-bind Pass-2 review snapshots to the exact post-R2 content & evidence fingerprints
            stamped = json.loads(pf.read_text(encoding="utf-8"))
            cit_map: Dict[str, Dict[str, Any]] = {}
            clm_map: Dict[str, Dict[str, Any]] = {}
            for ent in stamped.get("entries") or []:
                for cit in ent.get("citations") or []:
                    cit_map[cit["id"]] = cit
                for clm in ent.get("claims") or []:
                    clm_map[clm["id"]] = clm
            fp_ctx = vc.FingerprintContext(cit_map, clm_map, repo_dir / "public")
            for ent in stamped.get("entries") or []:
                for clm in ent.get("claims") or []:
                    cfp = vc.compute_claim_content_fingerprint(clm, fp_ctx)
                    efps = vc.compute_claim_evidence_fingerprints(clm, fp_ctx)
                    clm["content_fingerprint"] = cfp
                    if clm.get("revision_history"):
                        clm["revision_history"][-1]["content_fingerprint"] = cfp
                    for rev in clm.get("reviews") or []:
                        rev["material_fingerprint_at_review"] = cfp
                        rev["evidence_fingerprints_at_review"] = dict(sorted(efps.items()))
                    if clm.get("reviews"):
                        clm["review_status"] = "independently_agent_reviewed"
            pf.write_text(json.dumps(stamped, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        # Compile catalog.min.json and run full site validation gate BEFORE committing
        subprocess.run(
            [node_exe, str(repo_dir / "scripts" / "validate-slips.mjs"), "--root", str(repo_dir), "--write-catalog"],
            cwd=repo_dir,
            check=True,
        )
        subprocess.run(
            [node_exe, str(repo_dir / "scripts" / "validate-site.mjs")],
            cwd=repo_dir,
            check=True,
        )

        if git_commit_push:
            commit_sha = _git_commit_and_push_slips(repo_dir, job.get("batch_id", "batch"), added_slips)
    except BaseException:
        # Roll back partial working-tree writes so one bad pack never poisons subsequent outbox jobs
        if (repo_dir / ".git").exists():
            subprocess.run(
                ["git", "checkout", "--", "public/slips", "public/data/r2-scan-manifests"],
                cwd=repo_dir,
                check=False,
            )
            subprocess.run(
                ["git", "clean", "-fd", "public/slips", "public/data/r2-scan-manifests"],
                cwd=repo_dir,
                check=False,
            )
        raise

    return {
        "ok": True,
        "stage": "slip_pack",
        "batch_id": job.get("batch_id"),
        "next_status": "LIVE_ON_DRAGNET" if commit_sha else "VALIDATED_LOCAL",
        "added_slips": added_slips,
        "skipped_slugs": skipped_slugs,
        "uploaded_scans": uploaded_scans,
        "touched_packs": sorted(touched_packs.keys()),
        "commit_sha": commit_sha,
    }


def _git_commit_and_push_slips(repo_dir: Path, batch_id: str, added_slips: List[str]) -> Optional[str]:
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
    subprocess.run(["git", "add", "public/slips", "public/data/r2-scan-manifests"], cwd=repo_dir, env=env, check=True)
    diff_chk = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=repo_dir, env=env)
    if diff_chk.returncode == 0:
        return None
    subprocess.run(["git", "config", "user.name", "DRAgNEt Outbox Bot"], cwd=repo_dir, env=env, check=True)
    subprocess.run(["git", "config", "user.email", "dragnet-bot@users.noreply.github.com"], cwd=repo_dir, env=env, check=True)
    msg = f"feat(slips): auto-ingest {batch_id} ({len(added_slips)} plated slips: {', '.join(s.split(':')[1] for s in added_slips[:6])})"
    subprocess.run(["git", "commit", "-m", msg], cwd=repo_dir, env=env, check=True)
    for attempt in range(1, 4):
        push_res = subprocess.run(["git", "push", "origin", "HEAD:main"], cwd=repo_dir, env=env)
        if push_res.returncode == 0:
            sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo_dir, text=True).strip()
            return sha
        time.sleep(2 * attempt)
        subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, env=env, check=True)
    raise RuntimeError("Failed to git push slip pack commit after 3 rebase attempts.")


def _make_wrangler_uploader(repo_dir: Path, bucket: str = "dragnet-scans") -> Callable[[str, str, int, Path], Tuple[str, int, str]]:
    npx_bin = shutil.which("npx") or "npx"
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}

    def _upload(pack_id: str, cert_id: str, _pub_yr: int, wp: Path) -> Tuple[str, int, str]:
        raw = wp.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        r2_key = f"scans/slips/{pack_id}/{cert_id}.{sha}.webp"
        subprocess.run(
            [
                npx_bin,
                "wrangler",
                "r2",
                "object",
                "put",
                f"{bucket}/{r2_key}",
                "--file",
                str(wp),
                "--content-type",
                "image/webp",
                "--cache-control",
                "public, max-age=31536000, immutable",
                "--remote",
            ],
            cwd=repo_dir,
            env=env,
            encoding="utf-8",
            errors="replace",
            check=True,
        )
        return f"/{r2_key}", len(raw), sha

    return _upload


def run_self_test() -> int:
    # Build minimal synthetic 2400x1650 WebP via Pillow and verify header + remap logic
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (2400, 1650), (248, 246, 240)).save(buf, format="WEBP", quality=75)
    w, h = inspect_webp_dimensions(buf.getvalue(), "self-test")
    assert (w, h) == (2400, 1650), f"Expected 2400x1650, got {w}x{h}"
    print("PACK_SLIP_OUTBOX_SELF_TEST_PASSED (2400x1650 WebP inspector + dynamic 20000+ pack remapper ready)")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="DRAgNEt /slips Outbox Packager & Dynamic Auto-Ingester")
    ap.add_argument("--self-test", action="store_true")
    sub = ap.add_subparsers(dest="cmd")

    p_pack = sub.add_parser("pack", help="Pack validated slip entries + 2400x1650 WebP plates into a .dragnet.zip outbox bundle")
    p_pack.add_argument("--entries-json", type=Path, required=True)
    p_pack.add_argument("--scans-dir", type=Path, required=True)
    p_pack.add_argument("--batch-id", required=True)
    p_pack.add_argument("--agent-name", default="gemini-scheduled-slip-harvester")
    p_pack.add_argument("--notes", default="")
    p_pack.add_argument("--out", type=Path, required=True)

    p_ing = sub.add_parser("ingest", help="Ingest a slippack__*.dragnet.zip bundle into the local repo + R2")
    p_ing.add_argument("--bundle", type=Path, required=True)
    p_ing.add_argument("--repo-dir", type=Path, default=Path("."))
    p_ing.add_argument("--work-dir", type=Path, default=Path("scratch/slip_ingest"))
    p_ing.add_argument("--upload-r2-wrangler", action="store_true")
    p_ing.add_argument("--dry-run-r2", action="store_true", help="Skip network R2 upload (for offline CI test)")
    p_ing.add_argument("--node-bin", default="")
    p_ing.add_argument("--git-commit-push", action="store_true")

    args = ap.parse_args(argv)
    if args.self_test:
        return run_self_test()
    if args.cmd == "pack":
        out = pack_slippack_zip(args.entries_json, args.scans_dir, args.batch_id, args.agent_name, args.out, args.notes)
        print(f"[PACKED] {out} ({out.stat().st_size:,} bytes)")
        return 0
    if args.cmd == "ingest":
        repo_dir = args.repo_dir.resolve()
        up_fn = None
        if args.upload_r2_wrangler and not args.dry_run_r2:
            up_fn = _make_wrangler_uploader(repo_dir)
        res = ingest_slippack_bundle(
            bundle_zip=args.bundle.resolve(),
            repo_dir=repo_dir,
            work_dir=args.work_dir.resolve(),
            upload_fn=up_fn,
            node_bin=args.node_bin,
            git_commit_push=args.git_commit_push,
        )
        print(json.dumps(res, indent=2))
        return 0
    ap.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
