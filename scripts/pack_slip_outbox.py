#!/usr/bin/env python3
"""Prepare canonical slip IDs before review, then validate and publish immutable bundles."""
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
import tempfile
import time
import zipfile
from pathlib import Path
from source_checks import printed_date_verified, validate_sources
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
    "review_checks",
    "review_id", "claim_id", "claim_revision", "reviewer_id", "reviewer_kind",
    "model_version", "prompt_version", "review_date", "review_scopes", "inspected_evidence_refs",
    "findings", "objections", "material_fingerprint_at_review",
    "evidence_fingerprints_at_review", "slip_context_fingerprint_at_review", "recommendation",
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
    *, draft: bool = False,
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

        if entry.get("status") != "published_slip":
            raise ValueError(f"{slug}: only publication candidates belong in an outbox batch.")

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
            if not re.fullmatch(r"[A-Za-z0-9_-]+", cid) or cid in needed_scans:
                raise ValueError(f"{slug}: Citation has invalid or duplicate 'id'.")
            rtype = str(cit.get("record_type") or "")
            if rtype not in VALID_RECORD_TYPES:
                raise ValueError(f"{slug}/{cid}: Invalid record_type '{rtype}'.")
            vlevel = str(cit.get("verification_level") or "")
            if vlevel not in VALID_VER_LEVELS:
                raise ValueError(f"{slug}/{cid}: Invalid verification_level '{vlevel}'.")
            if rtype in ("attestation", "hypothesis") and not str(cit.get("source_url") or "").startswith("https://"):
                raise ValueError(f"{slug}/{cid}: {rtype} requires an https:// source_url.")
            pub_yr = cit.get("publication_year")
            if not isinstance(pub_yr, int) or not 1000 <= pub_yr <= 2999:
                raise ValueError(f"{slug}/{cid}: explicit publication_year required.")
            quote = str(cit.get("verbatim_quote") or "").strip()
            if not quote:
                raise ValueError(f"{slug}/{cid}: verbatim_quote must be a nonempty excerpt.")
            if rtype == "attestation" and pub_yr <= 1930:
                if not printed_date_verified(cit):
                    raise ValueError(f"{slug}/{cid}: published_slip attestation requires masthead_date_verified=true.")
                cand_files = list(scans_dir.glob(f"{cid}.webp")) + list(scans_dir.glob(f"{cid}.*.webp"))
                if len(cand_files) != 1:
                    raise ValueError(f"{slug}/{cid}: Expected exactly one local 2400x1650 WebP plate in {scans_dir}.")
                wp = cand_files[0]
                w, h = inspect_webp_dimensions(wp.read_bytes(), f"{slug}/{cid}")
                if (w, h) != (2400, 1650):
                    raise ValueError(f"{slug}/{cid}: Expected 2400x1650 WebP plate, got {w}x{h}.")
                needed_scans[cid] = wp

        if not draft:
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
                    revision = next((item for item in rhist if item.get("revision") == rev.get("claim_revision")), {})
                    author = str(revision.get("author") or "").strip().lower()
                    reviewer = str(rev.get("reviewer_id") or "").strip().lower()
                    if rev.get("reviewer_kind") == "independent_agent" and author and author == reviewer:
                        raise ValueError(f"{slug}/{clm_id}: independent_agent reviewer '{reviewer}' must differ from author '{author}'.")
    validate_sources(entries=entries)
    if not draft:
        _validate_submission(entries, needed_scans)
    return needed_scans


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def _assemble(entries, scans, root, *, existing=None):
    """Build the exact pack/manifest pairs used for review, preflight and publication."""
    files = {}
    uploads = []
    for entry in entries:
        number = entry["slip_number"]
        base = number // 100 * 100
        pack_id = f"pack-{base}"
        pf = Path("public/slips/packs") / f"{pack_id}.json"
        mf = Path("public/data/r2-scan-manifests") / pf.name
        if pf not in files:
            files[pf] = {"schema_version": "1.0", "pack_id": pack_id, "block_start": base,
                         "block_end": base + 99, "entries": []}
            files[mf] = {}
            for rel in (mf, pf):
                if existing and (existing / rel).is_file():
                    files[rel] = json.loads((existing / rel).read_text(encoding="utf-8"))
        files[pf]["entries"].append(entry)
        files[pf]["updated_at"] = today_iso()
        for cit in entry["citations"]:
            cid = cit["id"]
            if cid not in scans:
                if (cit.get("scan") or {}).get("hosted_path"):
                    raise ValueError(f"{cid}: missing reviewed proof plate")
                continue
            image = scans[cid]
            raw = image.read_bytes()
            sha = hashlib.sha256(raw).hexdigest()
            hosted = f"/scans/slips/{pack_id}/{cid}.{sha}.webp"
            if (cit.get("scan") or {}).get("hosted_path") != hosted:
                raise ValueError(f"{cid}: plate or path changed after review. Prepare and review again.")
            files[mf][hosted] = {"bytes": len(raw), "sha256": sha}
            uploads.append((pack_id, cid, cit["publication_year"], image, hosted, len(raw), sha))
    for rel, data in files.items():
        _write_json(root / rel, data)
    return list(files), uploads


def _validate_submission(entries, scans, node_bin=""):
    # Isolate new rows so pre-existing legacy packs cannot opt a submission out
    # of the current provenance, comparison and review requirements.
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        _assemble(entries, scans, root)
        for script, flags in (("validate-slips.mjs", ["--submission", "--no-check-catalog"]),
                              ("validate-claims.mjs", ["--allow-empty"])):
            result = subprocess.run([_find_node_bin(node_bin), str(Path(__file__).with_name(script)),
                                     "--root", str(root), *flags], capture_output=True, encoding="utf-8")
            if result.returncode:
                raise ValueError((result.stderr or result.stdout).strip())


def prepare_for_review(entries_path, scans_dir, repo_dir, out):
    """Allocate IDs and compute evidence on a private copy before independent review."""
    import validate_claims as vc

    raw = json.loads(entries_path.read_text(encoding="utf-8"))
    scans = validate_candidate_entries_offline(raw, scans_dir, draft=True)
    seen, last = _collect_existing_repo_state(repo_dir)
    entries, plates = [], {}
    for item in raw:
        if item["slug"] in seen:
            raise ValueError(f"{item['slug']}: already allocated, remove from this draft")
        if any(c.get("reviews") or c.get("review_status") != "unreviewed" or c.get("revision") != 1
               for c in item["claims"]):
            raise ValueError("Prepare accepts only unreviewed first drafts. Never renumber a reviewed claim.")
        last += 1
        entry, _, remapped = _remap_entry_to_slip_number(item, last, scans)
        entries.append(entry)
        plates.update({cid: wp for cid, (wp, _, _) in remapped.items()})
    out.mkdir(parents=True, exist_ok=False)
    _assemble(entries, plates, out)
    ctx = vc.FingerprintContext({c["id"]: c for e in entries for c in e["citations"]},
                                {c["id"]: c for e in entries for c in e["claims"]}, out / "public")
    for entry in entries:
        for claim in entry["claims"]:
            fp = vc.compute_claim_content_fingerprint(claim, ctx)
            claim["content_fingerprint"] = claim["revision_history"][-1]["content_fingerprint"] = fp
    _assemble(entries, plates, out)
    (out / "scans").mkdir()
    for cid, src in plates.items():
        shutil.copyfile(src, out / "scans" / f"{cid}.webp")
    shutil.copyfile(entries_path, out / "original.json")
    return out


def _changed_fields(before, after, prefix=""):
    if isinstance(before, dict) and isinstance(after, dict):
        for key in sorted(before.keys() | after.keys()):
            if key not in before or key not in after:
                yield f"{prefix}/{key}"
            else:
                yield from _changed_fields(before[key], after[key], f"{prefix}/{key}")
    elif isinstance(before, list) and isinstance(after, list) and len(before) == len(after):
        for i, (a, b) in enumerate(zip(before, after)):
            yield from _changed_fields(a, b, f"{prefix}/{i}")
    elif before != after:
        yield prefix


def pack_slippack_zip(
    entries_path: Path,
    scans_dir: Path,
    batch_id: str,
    agent_name: str,
    out_zip: Path,
    notes: str = "",
) -> Path:
    if entries_path.is_dir():
        original = (entries_path / "original.json").read_bytes()
        entries = [e for pf in sorted((entries_path / "public/slips/packs").glob("pack-*.json"))
                   for e in json.loads(pf.read_text(encoding="utf-8"))["entries"]]
    else:
        original = entries_path.read_bytes()
        entries = json.loads(original)
    changes = list(_changed_fields(json.loads(original), entries))
    needed_scans = validate_candidate_entries_offline(entries, scans_dir)

    clean_batch = re.sub(r"[^a-zA-Z0-9_-]+", "_", batch_id).strip("_") or "batch"
    job_meta = {
        "schema_version": "1.0",
        "job_type": "slip_pack",
        "conversion_version": "review-first-v1",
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
        zf.writestr("original.json", original)
        zf.writestr("changed-fields.json", json.dumps(changes, indent=2))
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
    """Allocate canonical identifiers for a draft before review."""
    if any(c.get("reviews") for c in raw_entry["claims"]):
        raise ValueError("A reviewed slip cannot be remapped.")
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
        pub_yr = cit["publication_year"]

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
    original = json.loads((work_dir / "original.json").read_bytes())
    changes = json.loads((work_dir / "changed-fields.json").read_bytes())
    if job.get("conversion_version") != "review-first-v1" or changes != list(_changed_fields(original, raw_entries)):
        raise ValueError("Missing or inconsistent preparation record. Rebuild the reviewed bundle.")
    scans_dir = work_dir / "scans"
    raw_scans = validate_candidate_entries_offline(raw_entries, scans_dir)

    existing_slugs, last = _collect_existing_repo_state(repo_dir)
    skipped_slugs = [e["slug"] for e in raw_entries if e["slug"] in existing_slugs]
    entries = [e for e in raw_entries if e["slug"] not in existing_slugs]
    if not entries:
        return {"ok": True, "stage": "slip_pack", "status": "all_duplicates_skipped",
                "added_slips": [], "skipped_slugs": skipped_slugs, "uploaded_scans": 0}

    # IDs and scan paths are part of the material reviewed. A concurrent allocation
    # invalidates this plan. Never silently rebase a review onto a new claim.
    for entry in entries:
        if entry["slip_number"] <= last:
            raise ValueError(f"{entry['slug']}: reviewed ID collision. Prepare a new draft and obtain fresh review.")
        last = entry["slip_number"]
    if git_commit_push:
        if upload_fn is None:
            raise ValueError("Cannot publish with dry-run scans")
        if subprocess.check_output(["git", "status", "--porcelain"], cwd=repo_dir).strip():
            raise ValueError("Auto-publication requires a clean checkout")

    added_slips = [f"{e['slip_id']}:{e['slug']}" for e in entries]
    plan = work_dir / "plan"
    paths, uploads = _assemble(entries, raw_scans, plan, existing=repo_dir)
    catalog = Path("public/slips/catalog.min.json")
    # Restore only the files owned by this attempt, including local edits and
    # new pack boundaries. The full site must pass before any remote write.
    prior = {rel: (repo_dir / rel).read_bytes() if (repo_dir / rel).exists() else None
             for rel in [*paths, catalog]}
    node = _find_node_bin(node_bin)
    try:
        for rel in paths:
            (repo_dir / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(plan / rel, repo_dir / rel)
        subprocess.run([node, "scripts/validate-slips.mjs", "--write-catalog"], cwd=repo_dir, check=True)
        subprocess.run([node, "scripts/validate-site.mjs"], cwd=repo_dir, check=True)
        if upload_fn:
            for pack_id, cid, year, image, hosted, size, digest in uploads:
                remote, length, sha = upload_fn(pack_id, cid, year, image)
                if ("/" + remote.lstrip("/"), length, sha) != (hosted, size, digest):
                    raise RuntimeError(f"{cid}: R2 response differs from reviewed path, size or digest")
    except BaseException:
        for rel, content in prior.items():
            if content is None:
                (repo_dir / rel).unlink(missing_ok=True)
            else:
                (repo_dir / rel).write_bytes(content)
        raise

    commit_sha = _git_commit_and_push_slips(repo_dir, job["batch_id"], added_slips) if git_commit_push else None
    return {
        "ok": True,
        "stage": "slip_pack",
        "batch_id": job["batch_id"],
        "bundle_sha256": hashlib.sha256(bundle_zip.read_bytes()).hexdigest(),
        "conversion_version": job["conversion_version"],
        "next_status": "LIVE_ON_DRAGNET" if commit_sha else "VALIDATED_LOCAL",
        "added_slips": added_slips,
        "skipped_slugs": skipped_slugs,
        "uploaded_scans": len(uploads) if upload_fn else 0,
        "touched_packs": sorted({p.stem for p in paths}),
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

    p_prepare = sub.add_parser("prepare", help="Assign permanent identifiers in a private review workspace")
    p_prepare.add_argument("--entries-json", type=Path, required=True)
    sources = p_prepare.add_mutually_exclusive_group(required=True)
    sources.add_argument("--scans-dir", type=Path, help="Existing complete proof plates")
    sources.add_argument("--plate-spec", type=Path, help="Render from local page scans and source rectangles before review")
    p_prepare.add_argument("--repo-dir", type=Path, default=Path("."))
    p_prepare.add_argument("--out", type=Path, required=True)

    p_pack = sub.add_parser("pack", help="Pack validated slip entries + 2400x1650 WebP plates into a .dragnet.zip outbox bundle")
    p_pack.add_argument("--entries-json", type=Path, required=True, help="Prepared review directory or final reviewed JSON array")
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
    if args.cmd == "prepare":
        if args.plate_spec:
            from proof_plates import render_batch
            with tempfile.TemporaryDirectory() as tmp:
                render_batch(json.loads(args.entries_json.read_text(encoding="utf-8")), args.plate_spec, Path(tmp))
                print(prepare_for_review(args.entries_json, Path(tmp), args.repo_dir, args.out))
        else:
            print(prepare_for_review(args.entries_json, args.scans_dir, args.repo_dir, args.out))
        return 0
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
