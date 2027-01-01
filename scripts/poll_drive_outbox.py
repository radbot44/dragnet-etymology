#!/usr/bin/env python3
"""GitHub Actions Google Drive Outbox Poller for DRAgNEt (v2.5 — Multi-Volume Content-Addressed R2 Sync).

Lists `.outbox.json` claim tickets and `.dragnet.zip` Pass 1 / Pass 2 bundles inside
the `dragnet_outbox` Google Drive folder, optionally requeues transient/cascaded items
from `failed/` (`--requeue-failed`), normalizes citation schemas to match Astro's
`CitationRecord` interface (`date_display`, `source_publication`, `source_archive`,
`page_and_column`, `scan.rights_note`), preserves content-addressed R2 `.<sha256>.webp`
paths across split multi-volume bundles (`part1..partN` + `final`), retries transient
Cloudflare R2 `(10001)` errors with exponential backoff, circuit-breaks per target/run
on failure so downstream volumes are not cascaded into `failed/`, checks immutable
review snapshots against the exact post-upsert R2 scan manifest, and
moves each user-owned Drive file into `processed/` (or `failed/` on error) without ever
calling `drive.files().create()`.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import zipfile
from pathlib import Path
from source_checks import printed_date_verified, validate_sources
from typing import Any, Callable, Dict, List, Optional, Set, Tuple, TypeVar


DEFAULT_MCP_HOST = "dragnet.tch.one"
DEFAULT_MCP_URL = f"https://{DEFAULT_MCP_HOST}/mcp"
DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]
TERMINAL_TARGET_STATUSES = {
    "STAGE_B_PACK_READY",
    "PR_OPENED",
    "LIVE_ON_DRAGNET",
    "PUBLISHED",
}
TRANSIENT_ERROR_MARKERS = (
    "(10001)",
    "we encountered an internal error",
    "please try again",
    "temporarily unavailable",
    "network connection lost",
    "service unavailable",
    "bad gateway",
    "gateway timeout",
    "timed out",
    "rate limit",
)

ALIAS_DROP_KEYS = {
    "publication_date",
    "display_date",
    "date",
    "page_or_column",
    "page_column",
    "pagination",
    "sense_gloss",
    "year",
    "proposer_agent",
    "author",
    "title",
    "publication",
    "publisher",
    "archive",
}

T = TypeVar("T")


def _is_transient_error(exc: BaseException) -> bool:
    msg = str(exc).lower()
    if any(marker in msg for marker in TRANSIENT_ERROR_MARKERS):
        return True
    resp = getattr(exc, "response", None)
    status_code = getattr(resp, "status_code", None)
    return status_code in {408, 429, 500, 502, 503, 504}


def _retry_transient(label: str, fn: Callable[[], T], max_attempts: int = 4, base_delay: float = 1.5) -> T:
    last_exc: Optional[BaseException] = None
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except Exception as exc:
            last_exc = exc
            if attempt >= max_attempts or not _is_transient_error(exc):
                raise
            delay = base_delay * (2 ** (attempt - 1))
            print(
                f"Transient error on {label} (attempt {attempt}/{max_attempts}: {exc}); retrying in {delay:.1f}s...",
                file=sys.stderr,
                flush=True,
            )
            time.sleep(delay)
    assert last_exc is not None
    raise last_exc


def remap_block_prefix(
    old_block: int,
    new_block: int,
    citations: List[Dict[str, Any]],
    scans_map: Dict[str, Path],
    texts: Dict[str, Optional[str]],
    rename_dir: Path,
) -> Tuple[List[Dict[str, Any]], Dict[str, Path], Dict[str, Optional[str]]]:
    if old_block == new_block:
        return citations, scans_map, texts

    def _sub(val: str) -> str:
        return (
            val.replace(f"CERT-{old_block}-", f"CERT-{new_block}-")
            .replace(f"cert-{old_block}-", f"cert-{new_block}-")
            .replace(f"RUN-{old_block}-", f"RUN-{new_block}-")
            .replace(f"CLM-{old_block}-", f"CLM-{new_block}-").replace(f"clm-{old_block}-", f"clm-{new_block}-")
            .replace(f"REV-{old_block}-", f"REV-{new_block}-").replace(f"rev-{old_block}-", f"rev-{new_block}-")
            .replace(f"Case {old_block}", f"Case {new_block}")
        )

    remapped_cits = json.loads(_sub(json.dumps(citations, ensure_ascii=False)))
    rename_dir.mkdir(parents=True, exist_ok=True)
    remapped_scans: Dict[str, Path] = {}
    for cid, p in scans_map.items():
        ncid = _sub(cid)
        dst = rename_dir / f"{ncid}.webp"
        shutil.copy2(p, dst)
        remapped_scans[ncid] = dst

    remapped_texts = {k: (_sub(v) if isinstance(v, str) else v) for k, v in texts.items()}
    return remapped_cits, remapped_scans, remapped_texts


def remap_target_id(
    old_tid: Optional[str],
    new_tid: str,
    citations: List[Dict[str, Any]],
    texts: Dict[str, Optional[str]],
) -> Tuple[List[Dict[str, Any]], Dict[str, Optional[str]]]:
    old_clean = (old_tid or "").strip()
    new_clean = new_tid.strip().upper()
    if not new_clean or old_clean.upper() == new_clean:
        return citations, texts

    remapped_cits: List[Dict[str, Any]] = []
    for c in citations:
        c_copy = dict(c)
        if "target_id" in c_copy:
            c_copy["target_id"] = new_clean
        remapped_cits.append(c_copy)

    tok_re = re.compile(rf"\b{re.escape(old_clean)}\b", re.IGNORECASE) if old_clean else None
    remapped_texts: Dict[str, Optional[str]] = {}
    for k, v in texts.items():
        if not isinstance(v, str):
            remapped_texts[k] = v
            continue
        updated = v
        if k == "case.md":
            updated = re.sub(r"^targetId:\s*.*$", f"targetId: '{new_clean}'", updated, count=1, flags=re.MULTILINE)
            if tok_re:
                updated = tok_re.sub(new_clean, updated)
        elif k == "claims.json":
            try:
                cdata = json.loads(updated)
                if isinstance(cdata, dict):
                    cdata["target_id"] = new_clean
                    updated = json.dumps(cdata, indent=2, ensure_ascii=False) + "\n"
            except Exception:
                if tok_re:
                    updated = tok_re.sub(new_clean, updated)
        elif tok_re:
            updated = tok_re.sub(new_clean, updated)
        remapped_texts[k] = updated
    return remapped_cits, remapped_texts


def _extract_case_metadata(
    job: Dict[str, Any],
    citations: List[Dict[str, Any]],
    case_md: Optional[str],
) -> Tuple[str, int, str]:
    case_slug = str(job.get("case_slug") or "").strip()
    headword = str(job.get("headword") or "").strip()
    if not headword and case_md:
        m_hw = re.search(r"^headword:\s*['\"]?([^'\"\n]+)['\"]?$", case_md, re.MULTILINE)
        if m_hw:
            headword = m_hw.group(1).strip()
    if not headword and citations:
        headword = str(citations[0].get("headword") or "").strip()
    if not headword:
        headword = case_slug.replace("-", " ")

    b_year: Optional[int] = None
    if job.get("baseline_year") is not None:
        try:
            b_year = int(job["baseline_year"])
        except Exception:
            b_year = None
    if b_year is None and case_md:
        m_yr = re.search(r"earliestKnownAttestation:[\s\S]*?\n\s+year:\s*(\d{4})\b", case_md)
        if m_yr:
            b_year = int(m_yr.group(1))
    if b_year is None and citations:
        yrs = [
            int(c["publication_year"])
            for c in citations
            if isinstance(c.get("publication_year"), int) and 1000 <= int(c["publication_year"]) <= 2100
        ]
        if yrs:
            b_year = min(yrs)
    if b_year is None or b_year <= 0:
        b_year = 1900

    category = str(job.get("category") or "").strip() or "vernacular_slang"
    return headword, b_year, category


def _infer_source_archive(url: str) -> str:
    u = url.lower()
    if "archive.org" in u:
        return "Internet Archive"
    if "loc.gov" in u:
        return "Library of Congress, Chronicling America"
    if "hathitrust.org" in u:
        return "HathiTrust Digital Library"
    if "cdnc.ucr.edu" in u:
        return "California Digital Newspaper Collection"
    if "greensdictofslang.com" in u:
        return "Green's Dictionary of Slang"
    if "oed.com" in u:
        return "Oxford English Dictionary"
    if "merriam-webster.com" in u:
        return "Merriam-Webster"
    if "worldwidewords.org" in u:
        return "World Wide Words"
    if "books.google." in u or "google.com/books" in u:
        return "Google Books"
    host = urllib.parse.urlsplit(url).netloc
    return host or "External Archive"


def _paren_to_bracket(text: str) -> str:
    cleaned = re.sub(r"\s*\(eds?\.\)", lambda m: ", " + m.group(0).strip("() "), text)
    return cleaned.replace("(", "[").replace(")", "]")


def _synthesize_source_publication(raw: Dict[str, Any]) -> str:
    existing = raw.get("source_publication")
    if isinstance(existing, str) and existing.strip():
        return existing.strip()

    author = str(raw.get("author") or "").strip()
    title = str(raw.get("title") or "").strip()
    pub = str(raw.get("publication") or raw.get("publisher") or "").strip()

    is_periodical = bool(re.search(r"\b(?:Vol\.|Whole No\.|Issue|No\.\s*\d)", pub))
    if is_periodical and pub:
        details = " — ".join(
            [x for x in [author, f'"{title}"' if title and not title.startswith('"') else title] if x]
        )
        return f"{pub} — {details}" if details else pub

    lead_parts = [_paren_to_bracket(p) for p in (author, title) if p]
    lead = ", ".join(lead_parts)
    if lead and pub:
        pub_clean = pub.strip("[]")
        return f"{lead} ({pub_clean})"
    return lead or pub or "Unspecified Source"


def normalize_citation_for_worker(raw: Dict[str, Any], role: str) -> Dict[str, Any]:
    """Normalize shard alias fields (`publication_date`, `author`/`title`/`publication`,
    `page_or_column`, `archive`) into canonical `CitationRecord` fields required by
    Astro (`[id].astro`, `ProofPlateGallery.astro`, `citations/[id].astro`) and mirror
    `validateCitationForUpsert` in `worker/index.ts`.
    """
    c = {k: v for k, v in raw.items() if k not in ALIAS_DROP_KEYS}
    cid = str(raw.get("id") or "")
    c["id"] = cid
    c["slug"] = str(raw.get("slug") or cid.lower())
    c["case_slug"] = str(raw.get("case_slug") or "")
    c["headword"] = str(raw.get("headword") or c["case_slug"])
    c["attested_form"] = str(raw.get("attested_form") or c["headword"])
    c["record_type"] = raw.get("record_type")
    c["record_subtype"] = raw.get("record_subtype", None)
    c["verification_level"] = "discovered" if role == "proposer" else raw.get("verification_level")
    c["verified_by_agent"] = raw.get("verified_by_agent", None)
    c["human_verified_by"] = raw.get("human_verified_by", None)
    c["human_verified_date"] = raw.get("human_verified_date", None)
    c["external_recognition"] = raw.get("external_recognition", None)

    pub_yr = raw.get("publication_year", raw.get("year"))
    c["publication_year"] = int(pub_yr) if isinstance(pub_yr, int) else pub_yr
    c["sort_date"] = str(raw.get("sort_date") or "")

    date_disp = raw.get("date_display") or raw.get("publication_date") or raw.get("display_date") or raw.get("date")
    c["date_display"] = str(date_disp if date_disp is not None else (pub_yr or c["sort_date"])).strip()

    c["short_gloss"] = str(raw.get("short_gloss") or raw.get("sense_gloss") or "").strip()
    c["source_publication"] = _synthesize_source_publication(raw)
    src_url = str(raw.get("source_url") or "").strip()
    c["source_url"] = src_url
    src_arch = raw.get("source_archive") or raw.get("archive")
    c["source_archive"] = str(src_arch).strip() if isinstance(src_arch, str) and src_arch.strip() else _infer_source_archive(src_url)

    pg = raw.get("page_and_column")
    if not isinstance(pg, str) or not pg.strip():
        pg = raw.get("page_or_column") or raw.get("page_column") or raw.get("pagination") or ""
    c["page_and_column"] = str(pg).strip()

    c["verbatim_quote"] = str(raw.get("verbatim_quote") or "")
    c["masthead_date_verified"] = printed_date_verified(raw)
    c["catalog_year"] = raw.get("catalog_year", None)
    c["masthead_year"] = raw.get("masthead_year", None)
    c["linguistic_note"] = str(raw.get("linguistic_note") or "")
    c["analysis_notes"] = str(raw.get("analysis_notes") or "")

    scan_in = raw.get("scan")
    if isinstance(scan_in, dict):
        hosted = scan_in.get("hosted_path")
        r_status = str(scan_in.get("rights_status") or (
            "us_public_domain_pre_1931" if isinstance(c["publication_year"], int) and c["publication_year"] <= 1930 else "in_copyright_link_only"
        ))
        r_note = str(scan_in.get("rights_note") or (
            f"Published {c['publication_year']}; US public domain."
            if isinstance(c["publication_year"], int) and c["publication_year"] <= 1930
            else "External archive link only; no scan hosted."
        ))
        scan_out: Dict[str, Any] = {
            "hosted_path": hosted,
            "rights_status": r_status,
            "rights_note": r_note,
        }
        if "rights_cleared" in scan_in:
            scan_out["rights_cleared"] = scan_in["rights_cleared"]
        c["scan"] = scan_out
    else:
        c["scan"] = {
            "hosted_path": None,
            "rights_status": (
                "in_copyright_link_only"
                if isinstance(c["publication_year"], int) and c["publication_year"] > 1930
                else "not_applicable"
            ),
            "rights_note": "External archive link only; no scan hosted.",
        }
    return c


def assert_astro_citation_fields(citations: List[Dict[str, Any]]) -> None:
    """Fail fast if any citation lacks a required string field read by Astro templates."""
    required_non_empty = (
        "id",
        "slug",
        "case_slug",
        "headword",
        "attested_form",
        "date_display",
        "sort_date",
        "short_gloss",
        "source_publication",
        "source_archive",
    )
    required_strings = ("source_url", "page_and_column", "verbatim_quote", "linguistic_note", "analysis_notes")
    for c in citations:
        cid = c.get("id", "<missing-id>")
        for k in required_non_empty:
            val = c.get(k)
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"{cid}: Astro CitationRecord field '{k}' must be a non-empty string (got {val!r})")
        for k in required_strings:
            val = c.get(k)
            if not isinstance(val, str):
                raise ValueError(f"{cid}: Astro CitationRecord field '{k}' must be a string (got {val!r})")
        sc = c.get("scan")
        if not isinstance(sc, dict) or not isinstance(sc.get("rights_status"), str) or not isinstance(sc.get("rights_note"), str):
            raise ValueError(f"{cid}: scan.rights_status and scan.rights_note must be strings")



WORKSPACE_IDENTIFIER_RE = re.compile(
    "|".join(
        [
            r"drive[.]google[.]com",
            r"docs[.]google[.]com",
            r"googledrive[:][/][/]",
            r"workspace[_]drive[_]folder[_]id",
            r"evidence[_]scans[_]folder[_]id",
            r"scan[_]evidence[_]drive[_]id",
            r"\bDrive\s+ID\b",
            r"[/]working[_]dir[/]",
            r"[/]home[/]spark[/]",
            r"artifacts[/]file[_]generation",
            r"\bwt-agent-\d+\b",
            r"\bc_[0-9a-f]{12,}\b",
        ]
    ),
    re.IGNORECASE,
)
RAW_DRIVE_ID_TOKEN_RE = re.compile(
    r"(?<![A-Za-z0-9_/-])(?:1[A-Za-z0-9_-]{27,49}|0B[A-Za-z0-9_-]{26,48})(?![A-Za-z0-9_/-])"
)


def _find_disallowed_workspace_token(text: Any, check_raw_drive_ids: bool = True) -> Optional[str]:
    s = "" if text is None else str(text)
    m = WORKSPACE_IDENTIFIER_RE.search(s)
    if m:
        return m.group(0)
    if check_raw_drive_ids:
        for gm in RAW_DRIVE_ID_TOKEN_RE.finditer(s):
            tok = gm.group(0)
            if re.search(r"[A-Z]", tok) and re.search(r"[a-z]", tok) and re.search(r"\d", tok):
                return tok
    return None


def assert_bundle_public_hygiene(
    texts: Dict[str, Optional[str]],
    citations: List[Dict[str, Any]],
) -> None:
    """Reject staged bundles carrying workspace paths, session IDs, or Google Drive links/IDs."""
    for artifact_name, content in sorted(texts.items()):
        if not content:
            continue
        hit = _find_disallowed_workspace_token(content, check_raw_drive_ids=True)
        if hit:
            raise ValueError(
                f"Bundle hygiene check failed in {artifact_name}: disallowed workspace or Drive identifier {hit!r}"
            )
    for cit in citations:
        cid = str(cit.get("id") or "<unknown-cert>")
        hit = _find_disallowed_workspace_token(json.dumps(cit, ensure_ascii=False), check_raw_drive_ids=False)
        if hit:
            raise ValueError(
                f"Bundle hygiene check failed in citations.json [{cid}]: disallowed workspace or Drive identifier {hit!r}"
            )


def _load_validate_submission_module(repo_dir: Path):
    script_path = repo_dir / "scripts" / "validate_submission.py"
    scripts_dir_str = str(script_path.parent.resolve())
    if scripts_dir_str not in sys.path:
        sys.path.insert(0, scripts_dir_str)
    spec = importlib.util.spec_from_file_location("dragnet_validate_submission", script_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load validate_submission.py from {script_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _load_validate_claims_module(repo_dir: Path):
    script_path = repo_dir / "scripts" / "validate_claims.py"
    spec = importlib.util.spec_from_file_location("dragnet_validate_claims", script_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load validate_claims.py from {script_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _load_repo_r2_manifest(repo_dir: Path) -> Dict[str, Dict[str, Any]]:
    manifest: Dict[str, Dict[str, Any]] = {}
    base_manifest_path = repo_dir / "public" / "data" / "r2-scan-manifest.json"
    if base_manifest_path.exists():
        try:
            data = json.loads(base_manifest_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                manifest.update(data)
        except Exception:
            pass
    per_case_dir = repo_dir / "public" / "data" / "r2-scan-manifests"
    if per_case_dir.is_dir():
        for mf in sorted(per_case_dir.glob("*.json")):
            try:
                data = json.loads(mf.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    manifest.update(data)
            except Exception:
                pass
    return manifest


def reconcile_and_validate_claims(
    *,
    claims_raw: str,
    case_md_raw: Optional[str],
    citations: List[Dict[str, Any]],
    role: str,
    case_slug: str,
    target_id: str,
    block_number: Optional[int],
    provisional_block: Optional[int],
    r2_entries: Dict[str, Dict[str, Any]],
    repo_dir: Path,
    stage_root: Path,
    extra_docs: Optional[Dict[str, Optional[str]]] = None,
    run_full_submission_validator: bool = False,
    previous_claims: Optional[List[Dict[str, Any]]] = None,
) -> str:
    """Stage an isolated PR-equivalent tree (`public/data/r2-scan-manifest.json`,
    Worker-normalized `public/ledgers/{slug}.json`, `public/claims/{slug}.json`,
    Case File and optional Word Story), verify incoming reviews without altering them and stamp unreviewed claim
    SHA-256 digests against the normalized citations and real R2 WebP hashes, and
    verify 0 errors via `validate_claims.py`.
    """
    repo_dir = repo_dir.resolve()
    stage_root = stage_root.resolve()
    shutil.rmtree(stage_root, ignore_errors=True)
    pub_dir = stage_root / "public"
    data_dir = pub_dir / "data"
    ledgers_dir = pub_dir / "ledgers"
    claims_dir = pub_dir / "claims"
    cases_dir = stage_root / "src" / "content" / "cases"
    for d in (data_dir, ledgers_dir, claims_dir, cases_dir):
        d.mkdir(parents=True, exist_ok=True)

    repo_schemas = repo_dir / "schemas"
    if repo_schemas.exists():
        shutil.copytree(repo_schemas, stage_root / "schemas")

    merged_manifest: Dict[str, Dict[str, Any]] = _load_repo_r2_manifest(repo_dir)
    for k, v in r2_entries.items():
        norm_key = "/" + k.lstrip("/")
        entry_val = {"bytes": int(v["bytes"]), "sha256": str(v["sha256"]).lower()}
        merged_manifest[norm_key] = entry_val

    (data_dir / "r2-scan-manifest.json").write_text(
        json.dumps(merged_manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    claims_data = json.loads(claims_raw)
    norm_citations = sorted(
        (normalize_citation_for_worker(c, role) for c in citations),
        key=lambda r: (str(r.get("sort_date") or ""), str(r.get("id") or "")),
    )
    assert_astro_citation_fields(norm_citations)

    first_headword = (
        str(norm_citations[0].get("headword") or claims_data.get("headword") or case_slug)
        if norm_citations
        else str(claims_data.get("headword") or case_slug)
    )
    resolved_case_num = (
        f"Case {block_number}"
        if block_number is not None
        else str(
            claims_data.get("case_number")
            or (f"Case {provisional_block}" if provisional_block is not None else "")
        )
    )
    if block_number is not None:
        claims_data["case_number"] = f"Case {block_number}"
    if target_id:
        claims_data["target_id"] = target_id

    (data_dir / "open-questions.json").write_text(
        json.dumps(
            {
                "schema_version": "3.0",
                "total_targets": 1,
                "targets": [
                    {
                        "target_id": target_id,
                        "headword": first_headword,
                        "status": "published_case",
                        "case_slug": case_slug,
                    }
                ],
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )

    (ledgers_dir / f"{case_slug}.json").write_text(
        json.dumps(
            {
                "schema_version": "3.0",
                "ledger_id": case_slug,
                "case_number": resolved_case_num,
                "target_id": target_id,
                "headword": first_headword,
                "citations": norm_citations,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    if case_md_raw:
        (cases_dir / f"{case_slug}.md").write_text(case_md_raw, encoding="utf-8")

    vc = _load_validate_claims_module(repo_dir)
    citation_by_id = {str(c["id"]): c for c in norm_citations if isinstance(c.get("id"), str)}
    claim_by_id = {
        str(clm["id"]): clm
        for clm in claims_data.get("claims", [])
        if isinstance(clm, dict) and isinstance(clm.get("id"), str)
    }

    from validate_claim_history import compare
    prior_file = repo_dir / "public" / "claims" / f"{case_slug}.json"
    previous = previous_claims
    if previous is None:
        previous = json.loads(prior_file.read_bytes())["claims"] if prior_file.exists() else []
    prior_by_id = {c["id"]: c for c in previous}
    r2_ctx = vc.FingerprintContext(citation_by_id, claim_by_id, pub_dir)
    mismatches = []
    for clm in claims_data.get("claims", []):
        if not isinstance(clm, dict):
            continue
        cid = str(clm.get("id") or "")
        new_fp = vc.compute_claim_content_fingerprint(clm, r2_ctx)
        new_ev = vc.compute_claim_evidence_fingerprints(clm, r2_ctx)
        prior = prior_by_id.get(cid, {})
        # A published review can become stale, but it must remain byte-for-byte
        # equivalent as parsed JSON. Never transfer approval across normalization.
        reviews = clm.get("reviews") or []
        fresh = [r for r in reviews[len(prior.get("reviews", [])):]
                 if r.get("claim_revision") == clm.get("revision")]
        if fresh and (clm.get("content_fingerprint") != new_fp or any(
                rev.get("material_fingerprint_at_review") != new_fp or
                rev.get("evidence_fingerprints_at_review") != new_ev for rev in fresh)):
            changed = set()
            for review in fresh:
                frozen = review.get("evidence_fingerprints_at_review") or {}
                changed.update(ref for ref in frozen.keys() | new_ev.keys()
                               if frozen.get(ref) != new_ev.get(ref))
            mismatches.append(f"{cid}: review snapshot differs from final evidence "
                              f"({', '.join(sorted(changed)) or 'claim material'}).")
        if not fresh and clm.get("review_status") == "unreviewed":
            clm["content_fingerprint"] = new_fp
            for entry in clm.get("revision_history") or []:
                if entry.get("revision") == clm.get("revision") and clm["revision"] > prior.get("revision", 0):
                    entry["content_fingerprint"] = new_fp

    if mismatches:
        raise ValueError(" ".join(mismatches) + " Prepare and review again.")
    history_errors = compare(previous, claims_data.get("claims", []), f"public/claims/{case_slug}.json")
    if history_errors:
        raise ValueError("Invalid review history: " + " | ".join(history_errors))

    claims_out = json.dumps(claims_data, indent=2, ensure_ascii=False) + "\n"
    claims_file = claims_dir / f"{case_slug}.json"
    claims_file.write_text(claims_out, encoding="utf-8")

    proc = subprocess.run(
        [
            sys.executable,
            str(repo_dir / "scripts" / "validate_claims.py"),
            "--root",
            str(stage_root),
            "--claims-dir",
            str(claims_dir),
            "--ledgers-dir",
            str(ledgers_dir),
            "--cases-dir",
            str(cases_dir),
            "--file",
            str(claims_file),
        ],
        cwd=str(repo_dir),
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"validate_claims.py failed:\n{proc.stdout}\n{proc.stderr}")

    if extra_docs:
        doc_targets = {
            "article.md": stage_root / "src" / "content" / "articles" / f"{case_slug}.md",
            "monograph.md": stage_root / "docs" / "monographs" / f"{case_slug}_monograph.md",
            "audit_report.md": stage_root / "docs" / "audits" / f"{case_slug}_redteam_audit.md",
            "oed_slips.md": stage_root / "docs" / "oed-slips" / f"{case_slug}.md",
        }
        for key, dest_path in doc_targets.items():
            txt_val = extra_docs.get(key)
            if txt_val is not None:
                dest_path.parent.mkdir(parents=True, exist_ok=True)
                dest_path.write_text(txt_val, encoding="utf-8")

    if case_md_raw:
        vs = _load_validate_submission_module(repo_dir)
        active_claims_map = {
            str(clm["id"]): (f"{case_slug}.json", str(clm.get("lifecycle_status") or ""))
            for clm in claims_data.get("claims", [])
            if isinstance(clm, dict) and isinstance(clm.get("id"), str)
        }
        oq_targets = {
            target_id: {
                "target_id": target_id,
                "headword": first_headword,
                "status": "published_case",
                "case_slug": case_slug,
            }
        }
        case_errs = vs.validate_case_file(
            cases_dir / f"{case_slug}.md",
            {case_slug: set(citation_by_id.keys())},
            oq_targets,
            active_claims_map,
            enforce_astro_schema=True,
        )
        if case_errs:
            raise ValueError(
                "Staged case.md failed Astro content-schema / cross-reference validation:\n - "
                + "\n - ".join(case_errs)
            )

    if run_full_submission_validator and case_md_raw:
        validators = [(sys.executable, "validate_submission.py")]
        if extra_docs and extra_docs.get("article.md") is not None:
            validators.append(("node", "validate-site.mjs"))
        for runtime, script in validators:
            proc = subprocess.run(
                [runtime, str(repo_dir / "scripts" / script), "--root", str(stage_root)],
                cwd=repo_dir, capture_output=True, encoding="utf-8",
            )
            if proc.returncode:
                raise ValueError(f"Staged bundle failed {script} in {stage_root.name}:\n{proc.stdout}\n{proc.stderr}")

    return claims_out


class McpBatchClient:
    def __init__(self, mcp_url: str, api_key: str) -> None:
        import requests

        self.mcp_url = mcp_url
        parsed = urllib.parse.urlsplit(mcp_url)
        self.public_origin = f"{parsed.scheme}://{parsed.netloc}"
        self.session = requests.Session()
        self.session.headers.update({
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "DRAgNEt-GitHub-Actions-Outbox-Ingester/2.5",
            "Authorization": f"Bearer {api_key}",
        })

    def _unwrap(self, item: Dict[str, Any]) -> Dict[str, Any]:
        if item.get("error"):
            raise RuntimeError(f"MCP JSON-RPC error: {item['error']}")
        res = item.get("result") or {}
        content = res.get("content") or []
        txt = content[0].get("text", "{}") if content else "{}"
        if res.get("isError"):
            raise RuntimeError(f"MCP tool error: {txt}")
        return json.loads(txt)

    def call_tool(self, name: str, arguments: Dict[str, Any], req_id: str = "1") -> Dict[str, Any]:
        def _do_call() -> Dict[str, Any]:
            resp = self.session.post(
                self.mcp_url,
                json={"jsonrpc": "2.0", "id": req_id, "method": "tools/call", "params": {"name": name, "arguments": arguments}},
                timeout=180,
            )
            resp.raise_for_status()
            return self._unwrap(resp.json())

        return _retry_transient(f"MCP {name}", _do_call)

    def upload_scans_chunked(
        self,
        case_slug: str,
        citations_by_id: Dict[str, Dict[str, Any]],
        scans_map: Dict[str, Path],
        chunk_size: int = 6,
    ) -> Tuple[int, Dict[str, Dict[str, Any]]]:
        items = sorted(scans_map.items())
        uploaded = 0
        manifest_entries: Dict[str, Dict[str, Any]] = {}
        for offset in range(0, len(items), chunk_size):
            chunk = items[offset:offset + chunk_size]
            batch = []
            local_meta_template: Dict[str, Tuple[str, int, str]] = {}
            for idx, (cid, wp) in enumerate(chunk, start=1):
                cit = citations_by_id[cid]
                yr = int(cit.get("publication_year", cit.get("year", 1900)))
                raw_bytes = wp.read_bytes()
                local_sha = hashlib.sha256(raw_bytes).hexdigest()
                request_id = f"up_{offset + idx}_{cid}"
                local_meta_template[request_id] = (cid, len(raw_bytes), local_sha)
                b64 = base64.b64encode(raw_bytes).decode("ascii")
                batch.append({
                    "jsonrpc": "2.0",
                    "id": request_id,
                    "method": "tools/call",
                    "params": {
                        "name": "upload_proof_scan",
                        "arguments": {
                            "case_slug": case_slug,
                            "cert_id": cid,
                            "publication_year": yr,
                            "image_base64": b64,
                        },
                    },
                })

            def _post_chunk() -> List[Tuple[str, str, int, str]]:
                resp = self.session.post(self.mcp_url, json=batch, timeout=180)
                resp.raise_for_status()
                data = resp.json()
                remaining = dict(local_meta_template)
                parsed_rows: List[Tuple[str, str, int, str]] = []
                for item in data:
                    res_obj = self._unwrap(item)
                    cid_item, size, digest = remaining.pop(item["id"])
                    rpath = res_obj["hosted_path"]
                    if res_obj["bytes"] != size or res_obj["sha256"] != digest:
                        raise ValueError(f"{cid_item}: uploaded scan differs from the outbox attachment")
                    parsed_rows.append((cid_item, rpath, size, digest))
                if remaining:
                    raise ValueError("Incomplete scan upload response")
                return parsed_rows

            chunk_results = _retry_transient(
                f"upload_proof_scan[{case_slug}:{offset + 1}..{offset + len(chunk)}]",
                _post_chunk,
            )
            for cid, rpath, size, digest in chunk_results:
                manifest_entries[rpath] = {"bytes": size, "sha256": digest}
                scan = citations_by_id[cid].get("scan")
                if scan and scan.get("hosted_path"):
                    scan["hosted_path"] = rpath
                uploaded += 1
        return uploaded, manifest_entries

    def fetch_public_scan_entry(self, hosted_path: str) -> Dict[str, Any]:
        origin = getattr(self, "public_origin", "") or ""
        if not origin:
            parsed = urllib.parse.urlsplit(self.mcp_url)
            origin = f"{parsed.scheme}://{parsed.netloc}"
        url = f"{origin}/{hosted_path.lstrip('/')}"

        def _do_get() -> Dict[str, Any]:
            resp = self.session.get(
                url,
                headers={
                    "Accept": "image/webp,*/*",
                    "User-Agent": (
                        "Mozilla/5.0 (compatible; Google-Agent; "
                        "+https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
                    ),
                },
                timeout=60,
            )
            resp.raise_for_status()
            raw = resp.content
            return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}

        return _retry_transient(f"GET {hosted_path}", _do_get)


def _extract_existing_scan_paths(brief: Dict[str, Any]) -> Dict[str, str]:
    """Map `CERT-XXXX-YYY` -> D1 `scan_hosted_path` from `get_target_brief.existing_citations`
    so final volumes of multi-part `.dragnet.zip` splits inherit content-addressed
    `.<sha256>.webp` paths uploaded by `part1..partN-1` (or earlier passes).
    """
    out: Dict[str, str] = {}
    for row in brief.get("existing_citations") or []:
        if not isinstance(row, dict):
            continue
        cid = str(row.get("id") or "").strip()
        shost = row.get("scan_hosted_path")
        if not shost and isinstance(row.get("scan"), dict):
            shost = row["scan"].get("hosted_path")
        if cid and isinstance(shost, str) and shost.strip():
            out[cid] = "/" + shost.strip().lstrip("/")
    return out


def check_frozen_scans(citations, packaged, inherited=None):
    """Bind attachments to the final content-addressed URLs before any writes."""
    by_id = {c["id"]: c for c in citations}
    errors = []
    for cid, entry in packaged.items():
        row = by_id.get(cid)
        if not row:
            errors.append(f"{cid}: orphan proof plate")
            continue
        expected = f"/scans/{row['case_slug']}/{cid}.{entry['sha256']}.webp"
        if row["scan"]["hosted_path"] != expected:
            errors.append(f"{cid}: packaged proof must be linked as {expected} before review")
    for cid, row in by_id.items():
        hosted = row["scan"]["hosted_path"]
        if not hosted or cid in packaged:
            continue
        prefix = f"/scans/{row['case_slug']}/{cid}"
        if not re.fullmatch(re.escape(prefix) + r"\.[a-f0-9]{64}\.webp", hosted):
            errors.append(f"{cid}: freeze the content-addressed scan path before review")
        elif inherited is not None and inherited.get(cid) != hosted:
            errors.append(f"{cid}: inherited scan changed after review")
    if errors:
        raise ValueError("; ".join(errors))


def preview_article_scans(
    citations: List[Dict[str, Any]],
    scans_map: Dict[str, Path],
    preview: Dict[str, Dict[str, Any]],
    repo_dir: Path,
    brief: Dict[str, Any],
    provisional_block: Optional[int],
    mcp: McpBatchClient,
) -> None:
    """Resolve proof from earlier volumes under the provisional IDs used in preflight."""
    manifest = _load_repo_r2_manifest(repo_dir)
    existing = {c["id"]: c for c in brief.get("existing_citations") or []}
    prior_paths = _extract_existing_scan_paths(brief)
    block = (brief.get("latest_run") or {}).get("block_number")
    for c in citations:
        cid = c["id"]
        hosted = c["scan"]["hosted_path"]
        if not hosted:
            continue
        prefix = f"/scans/{c['case_slug']}/{cid}"
        if not re.fullmatch(re.escape(prefix) + r"(?:\.[a-f0-9]{64})?\.webp", hosted):
            raise ValueError(f"{cid}: invalid scan path for article submission")
        if cid in scans_map:
            with scans_map[cid].open("rb") as image:
                header = image.read(12)
            if header[:4] != b"RIFF" or header[8:12] != b"WEBP":
                raise ValueError(f"{cid}: invalid packaged WebP")
            entry = preview[prefix + ".webp"]
            if hosted not in {prefix + ".webp", prefix + "." + entry["sha256"] + ".webp"}:
                raise ValueError(f"{cid}: packaged scan digest mismatch")
            preview[hosted] = entry
            continue
        actual_id = cid.replace(f"CERT-{provisional_block}-", f"CERT-{block}-") if block else cid
        prior = prior_paths.get(actual_id)
        if not prior:
            if hosted not in manifest:
                raise ValueError(f"{cid}: missing packaged or previously uploaded WebP")
            continue
        row = existing[actual_id]
        if row.get("scan_bytes") and row.get("scan_sha256"):
            preview[hosted] = {"bytes": row["scan_bytes"], "sha256": row["scan_sha256"]}
        else:
            preview[hosted] = manifest.get(prior) or mcp.fetch_public_scan_entry(prior)


def _try_get_brief_for_slug_or_id(
    mcp: McpBatchClient,
    case_slug: Optional[str],
    target_id: Optional[str],
    req_id: str = "brief",
) -> Optional[Dict[str, Any]]:
    lookup_key = (case_slug or "").strip().lower() or (target_id or "").strip().upper()
    if not lookup_key or lookup_key == "AUTO":
        return None
    try:
        brief = mcp.call_tool("get_target_brief", {"slug_or_id": lookup_key}, req_id)
    except Exception as exc:
        if "not found" in str(exc).lower():
            return None
        raise
    t_obj = brief.get("target")
    if case_slug and isinstance(t_obj, dict) and t_obj.get("slug"):
        if str(t_obj["slug"]).strip().lower() != case_slug.strip().lower():
            return None
    return brief


def normalize_bundle_stage(job_type: str) -> str:
    if job_type in {"pass1", "pass1_discovery", "pass1_discovery_bundle", "proposer"}:
        return "pass1"
    if job_type in {"pass2", "pass2_redteam", "pass2_audit_bundle", "redteam"}:
        return "pass2"
    if job_type in {"slip_pack", "article_pack"}:
        return job_type
    raise ValueError(f"Unsupported ZIP bundle job_type: {job_type}")


def process_local_bundle(
    local_file: Path,
    mcp: McpBatchClient,
    repo_dir: Optional[Path],
    work_dir: Path,
) -> Dict[str, Any]:
    if local_file.name.startswith("editorial__") and local_file.name.endswith(".outbox.json"):
        if not repo_dir:
            raise ValueError("Editorial ingestion requires a repository checkout")
        from ingest_editorial import ingest_editorial

        return ingest_editorial(local_file, repo_dir, publisher=mcp if os.environ.get("GITHUB_ACTIONS") == "true" else None)

    if local_file.name.lower().endswith(".article.md"):
        if not repo_dir:
            raise ValueError("Article Markdown ingestion requires --repo-dir pointing to dragnet-etymology checkout.")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, check=True)
        import pack_article_outbox

        return pack_article_outbox.ingest_article_outbox_item(
            local_file=local_file,
            repo_dir=repo_dir,
            work_dir=work_dir / "article_ingest",
            git_commit_push=(os.environ.get("GITHUB_ACTIONS") == "true"),
        )

    if local_file.name.endswith(".outbox.json"):
        job = json.loads(local_file.read_text(encoding="utf-8"))
        jtype = job.get("job_type")
        if jtype == "claim_pass1":
            tid_raw = str(job.get("target_id") or "").strip().upper()
            tid = tid_raw if tid_raw and tid_raw != "AUTO" else None
            cslug = str(job.get("case_slug") or job.get("slug") or "").strip().lower() or None
            hw = str(job.get("headword") or "").strip() or None
            agent = str(job.get("agent_name") or "gemini-scheduled-proposer")
            brief = _try_get_brief_for_slug_or_id(mcp, cslug, tid, "chk")
            if brief and str((brief.get("target") or {}).get("status")) == "CLAIMING_DISCOVERY":
                resolved_tid = str((brief.get("target") or {}).get("target_id") or tid or cslug)
                return {"ok": True, "status": "already_claimed", "target_id": resolved_tid}
            claim_args: Dict[str, Any] = {"agent_name": agent}
            if tid:
                claim_args["target_id"] = tid
            if cslug:
                claim_args["slug"] = cslug
            if hw:
                claim_args["headword"] = hw
            if job.get("baseline_year") is not None:
                claim_args["baseline_year"] = int(job["baseline_year"])
            if job.get("category"):
                claim_args["category"] = str(job["category"])
            res = mcp.call_tool("claim_next_target", claim_args, "clm")
            return {"ok": True, "claimed": res.get("claimed_run")}
        if jtype == "lock_pass2":
            rid = str(job["run_id"])
            agent = str(job.get("agent_name") or "gemini-scheduled-redteam")
            cslug = str(job.get("case_slug") or job.get("slug") or "").strip().lower() or None
            if not cslug:
                m_rid = re.match(r"^RUN-\d+-([a-z0-9-]+)$", rid, re.IGNORECASE)
                if m_rid:
                    cslug = m_rid.group(1).lower()
            tid_opt = str(job.get("target_id") or "").strip().upper() or None
            if cslug or tid_opt:
                brief_chk = _try_get_brief_for_slug_or_id(mcp, cslug, tid_opt, "lck_chk")
                cur_run = (brief_chk or {}).get("latest_run") or {}
                auth_rid = str(cur_run.get("run_id") or "").strip()
                if auth_rid:
                    rid = auth_rid
                if str(cur_run.get("run_id") or "") == rid and str(cur_run.get("status") or "") == "AUDITING_REDTEAM":
                    return {"ok": True, "locked": cur_run, "already_locked": True}
            res = mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": rid, "next_status": "AUDITING_REDTEAM", "agent_name": agent},
                "lck",
            )
            return {"ok": True, "locked": res}
        if jtype == "open_pr":
            rid = str(job["run_id"])
            pr_args: Dict[str, Any] = {"run_id": rid, "draft": bool(job.get("draft", True))}
            if job.get("agent_name"):
                pr_args["agent_name"] = str(job["agent_name"])
            if job.get("pr_title"):
                pr_args["pr_title"] = str(job["pr_title"])
            try:
                pr_res = mcp.call_tool("open_case_pull_request", pr_args, "pr_ticket")
            except Exception as exc:
                if "not found" not in str(exc).lower():
                    raise
                cslug = str(job.get("case_slug") or job.get("slug") or "").strip().lower() or None
                if not cslug:
                    m_rid = re.match(r"^RUN-\d+-([a-z0-9-]+)$", rid, re.IGNORECASE)
                    if m_rid:
                        cslug = m_rid.group(1).lower()
                tid_opt = str(job.get("target_id") or "").strip().upper() or None
                brief_chk = _try_get_brief_for_slug_or_id(mcp, cslug, tid_opt, "pr_chk")
                auth_rid = str(((brief_chk or {}).get("latest_run") or {}).get("run_id") or "").strip()
                if not auth_rid or auth_rid == rid:
                    raise
                rid = auth_rid
                pr_args["run_id"] = rid
                pr_res = mcp.call_tool("open_case_pull_request", pr_args, "pr_ticket_retry")
            return {"ok": True, "run_id": rid, "next_status": "PR_OPENED", "pull_request": pr_res}
        raise ValueError(f"Unsupported JSON ticket job_type: {jtype}")

    with zipfile.ZipFile(local_file, "r") as zf:
        zf.extractall(work_dir)

    job = json.loads((work_dir / "outbox_job.json").read_text(encoding="utf-8"))
    stage = normalize_bundle_stage(str(job["job_type"]))
    if stage == "slip_pack":
        if not repo_dir:
            raise ValueError("slip_pack ingestion requires --repo-dir pointing to dragnet-etymology checkout.")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, check=True)
        import pack_slip_outbox

        def _mcp_slip_uploader(pack_id: str, cert_id: str, pub_yr: int, wp: Path):
            b64 = base64.b64encode(wp.read_bytes()).decode("ascii")
            res = mcp.call_tool(
                "upload_proof_scan",
                {
                    "case_slug": f"slips/{pack_id}",
                    "cert_id": cert_id,
                    "publication_year": int(pub_yr),
                    "image_base64": b64,
                },
                f"slip_up_{cert_id}",
            )
            return str(res["hosted_path"]), int(res["bytes"]), str(res["sha256"])

        return pack_slip_outbox.ingest_slippack_bundle(
            bundle_zip=local_file,
            repo_dir=repo_dir,
            work_dir=work_dir / "slip_ingest",
            upload_fn=_mcp_slip_uploader,
            git_commit_push=(os.environ.get("GITHUB_ACTIONS") == "true"),
        )
    if stage == "article_pack":
        if not repo_dir:
            raise ValueError("article_pack ingestion requires --repo-dir pointing to dragnet-etymology checkout.")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, check=True)
        import pack_article_outbox

        return pack_article_outbox.ingest_article_outbox_item(
            local_file=local_file,
            repo_dir=repo_dir,
            work_dir=work_dir / "article_ingest",
            git_commit_push=(os.environ.get("GITHUB_ACTIONS") == "true"),
        )
    target_id = str(job.get("target_id") or "AUTO").strip().upper()
    case_slug = str(job["case_slug"]).strip().lower()
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", case_slug):
        raise ValueError("Invalid case_slug in outbox bundle")
    agent_name = str(job["agent_name"] or "").strip()
    role = str(job.get("role") or ("proposer" if stage == "pass1" else "redteam"))
    raw_citations_in = json.loads((work_dir / "citations.json").read_text(encoding="utf-8"))
    citations = [normalize_citation_for_worker(c, role) for c in raw_citations_in]
    assert_astro_citation_fields(citations)

    scans_dir = work_dir / "scans"
    scans_map = {p.stem: p for p in sorted(scans_dir.glob("*.webp"))} if scans_dir.exists() else {}

    def _read_opt(name: str) -> Optional[str]:
        p = work_dir / name
        return p.read_text(encoding="utf-8") if p.exists() else None

    texts: Dict[str, Optional[str]] = {
        "dossier.md": _read_opt("dossier.md"),
        "case.md": _read_opt("case.md"),
        "article.md": _read_opt("article.md"),
        "monograph.md": _read_opt("monograph.md"),
        "audit_report.md": _read_opt("audit_report.md"),
        "oed_slips.md": _read_opt("oed_slips.md"),
        "claims.json": _read_opt("claims.json"),
        "prior_art_baselines.json": _read_opt("prior_art_baselines.json"),
        "corpus_search_summary.json": _read_opt("corpus_search_summary.json"),
    }

    prov_block_raw = job.get("provisional_block")
    prov_block: Optional[int] = int(prov_block_raw) if prov_block_raw is not None else None
    if prov_block is None and citations:
        m_cblk = re.match(r"^CERT-(\d{3,})-", str(citations[0].get("id") or ""))
        if m_cblk:
            prov_block = int(m_cblk.group(1))

    planned_next_status = str(job.get("next_status") or ("AWAITING_AUDIT" if stage == "pass1" else "STAGE_B_PACK_READY"))
    assert_bundle_public_hygiene(texts, citations)

    has_article = texts["article.md"] is not None
    reviewed = any(c.get("reviews") for c in json.loads(texts["claims.json"] or "{}").get("claims", []))
    if reviewed and (not repo_dir or stage != "pass2" or planned_next_status != "STAGE_B_PACK_READY"):
        raise ValueError("Reviewed cases require a final Pass 2 checkout and frozen evidence.")
    if stage == "pass1" and role != "proposer":
        raise ValueError("Pass 1 requires the proposer role.")
    if stage == "pass2" and (role != "redteam" or not agent_name.strip()):
        raise ValueError("Pass 2 requires a named red-team reviewer.")
    if "article.md" in (job.get("included_artifacts") or []) and not has_article:
        raise ValueError("Declared article.md is missing from the bundle.")
    if has_article:
        if any(c["case_slug"] != case_slug for c in citations):
            raise ValueError("Article citation does not belong to the submitted case.")
        if not repo_dir or stage != "pass2" or planned_next_status != "STAGE_B_PACK_READY":
            raise ValueError("article.md requires a final Pass 2 bundle and --repo-dir.")
        if not (texts["article.md"] or "").strip():
            raise ValueError("Empty article.md in final Pass 2 bundle.")

    if repo_dir and stage == "pass2" and planned_next_status == "STAGE_B_PACK_READY":
        if not texts["case.md"]:
            raise ValueError("Bundle schema check failed: Pass 2 STAGE_B_PACK_READY bundle is missing required case.md.")
        if not texts["claims.json"]:
            raise ValueError("Bundle schema check failed: Pass 2 STAGE_B_PACK_READY bundle is missing required claims.json.")
        disc_attestations = [
            str(c.get("id") or "")
            for c in citations
            if c.get("record_type") == "attestation" and c.get("verification_level") == "discovered"
        ]
        if disc_attestations:
            raise ValueError(
                "Bundle citation verification floor failed: Pass 2 STAGE_B_PACK_READY attestation record(s) still marked "
                f"verification_level='discovered': {', '.join(disc_attestations)}"
            )

    final = stage == "pass2" and planned_next_status == "STAGE_B_PACK_READY"
    validate_sources(citations=citations, artifacts=texts if final else None, required=stage == "pass2")

    # Only inherited plates require a read-only brief before local validation.
    needs_prior = (has_article or reviewed) and any(
        c["scan"]["hosted_path"] and c["id"] not in scans_map for c in citations
    )
    brief = _try_get_brief_for_slug_or_id(mcp, case_slug, target_id) if needs_prior else None

    # Pre-flight structural & schema check BEFORE mutating R2 / D1
    if repo_dir and (texts["claims.json"] or texts["case.md"]):
        pf_tid = target_id if re.match(r"^TGT-\d{3,}$", target_id) else "TGT-999"
        pf_cits, pf_texts = remap_target_id(target_id, pf_tid, citations, texts)
        if pf_texts["claims.json"] or texts["claims.json"]:
            local_r2_preview = {
                f"/scans/{case_slug}/{cid}.webp": {
                    "bytes": wp.stat().st_size,
                    "sha256": hashlib.sha256(wp.read_bytes()).hexdigest(),
                }
                for cid, wp in scans_map.items()
            }
            if has_article or reviewed:
                if reviewed:
                    packaged = {cid: local_r2_preview[f"/scans/{case_slug}/{cid}.webp"] for cid in scans_map}
                    check_frozen_scans(pf_cits, packaged, _extract_existing_scan_paths(brief or {}))
                preview_article_scans(pf_cits, scans_map, local_r2_preview, repo_dir, brief or {}, prov_block, mcp)
            reconcile_and_validate_claims(
                claims_raw=pf_texts["claims.json"] or texts["claims.json"] or "{}",
                case_md_raw=pf_texts["case.md"],
                citations=pf_cits,
                role=role,
                case_slug=case_slug,
                target_id=pf_tid,
                block_number=None,
                provisional_block=prov_block,
                r2_entries=local_r2_preview,
                repo_dir=repo_dir,
                stage_root=work_dir / "preflight_val",
                extra_docs=pf_texts,
                run_full_submission_validator=has_article or reviewed,
            )
        elif pf_texts["case.md"]:
            vs = _load_validate_submission_module(repo_dir)
            tmp_case = work_dir / "preflight_case_only" / f"{case_slug}.md"
            tmp_case.parent.mkdir(parents=True, exist_ok=True)
            tmp_case.write_text(pf_texts["case.md"], encoding="utf-8")
            case_errs = vs.validate_case_file(
                tmp_case,
                {case_slug: {str(c["id"]) for c in pf_cits if c.get("id")}},
                {pf_tid: {"target_id": pf_tid, "status": "published_case", "case_slug": case_slug}},
                None,
                enforce_astro_schema=True,
            )
            if case_errs:
                raise ValueError(
                    "Staged case.md failed Astro content-schema validation:\n - " + "\n - ".join(case_errs)
                )

    if not needs_prior:
        brief = _try_get_brief_for_slug_or_id(mcp, case_slug, target_id)
    existing_scan_paths = _extract_existing_scan_paths(brief) if brief else {}
    t_obj = (brief or {}).get("target") or {}
    auth_target_id = str(t_obj.get("target_id") or (target_id if re.match(r"^TGT-\d{3,}$", target_id) else ""))
    t_status = str(t_obj.get("status") or "")
    latest_run = (brief or {}).get("latest_run") or {}
    run_id = str(latest_run.get("run_id") or job.get("run_id") or "")
    auth_block: Optional[int] = int(latest_run["block_number"]) if latest_run.get("block_number") else None

    if reviewed and (not auth_block or auth_block != prov_block or target_id != auth_target_id or
                     t_status == "QUEUED"):
        raise ValueError("Reviewed bundles require reserved final target and block IDs before review.")

    def _claim_offboard_or_queued(claim_agent: str, req_label: str) -> Tuple[str, str, int]:
        hw, b_yr, cat = _extract_case_metadata(job, citations, texts["case.md"])
        claim_payload: Dict[str, Any] = {
            "slug": case_slug,
            "headword": hw,
            "baseline_year": b_yr,
            "category": cat,
            "agent_name": claim_agent,
        }
        if re.match(r"^TGT-\d{3,}$", target_id):
            claim_payload["target_id"] = target_id
        claimed = mcp.call_tool("claim_next_target", claim_payload, req_label)
        c_run = claimed["claimed_run"]
        return str(c_run["target_id"]), str(c_run["run_id"]), int(c_run["block_number"])

    if stage == "pass1":
        if brief is None:
            auth_target_id, run_id, auth_block = _claim_offboard_or_queued(agent_name, "claim_offboard")
        elif t_status == "QUEUED":
            claimed = mcp.call_tool(
                "claim_next_target",
                {"target_id": auth_target_id, "slug": case_slug, "agent_name": agent_name},
                "claim",
            )
            c_run = claimed["claimed_run"]
            auth_target_id = str(c_run.get("target_id") or auth_target_id)
            run_id = str(c_run["run_id"])
            auth_block = int(c_run["block_number"])
        elif t_status == "NEEDS_PHASE_2" and job.get("resume_phase2"):
            resumed = mcp.call_tool(
                "resume_phase2_run",
                {"run_id_or_slug": run_id or auth_target_id or case_slug, "agent_name": agent_name},
                "resume",
            )
            r_run = resumed["resumed_run"]
            auth_target_id = str(r_run.get("target_id") or auth_target_id)
            run_id = str(r_run["run_id"])
            auth_block = int(r_run["block_number"])
        elif t_status == "CLAIMING_DISCOVERY":
            run_id = str(latest_run["run_id"])
            auth_block = int(latest_run["block_number"])
            prop_owner = str(latest_run.get("proposer_agent") or "").strip()
            if prop_owner and prop_owner != agent_name:
                raise ValueError("Pass 1 agent does not own the existing run.")
        else:
            raise RuntimeError(f"Target {auth_target_id or case_slug} status is '{t_status}', cannot ingest Pass 1.")
    elif stage == "pass2":
        r_status = str(latest_run.get("status") or "")
        if brief is None or t_status == "QUEUED":
            prop_agent = str(job.get("proposer_agent") or "").strip()
            if not prop_agent or prop_agent.casefold() == agent_name.strip().casefold():
                raise ValueError("Pass 2 requires an explicit proposer distinct from the reviewer.")
            auth_target_id, run_id, auth_block = _claim_offboard_or_queued(prop_agent, "claim_offboard_p2")
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AWAITING_AUDIT", "agent_name": prop_agent},
                "adv_p1_offboard",
            )
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AUDITING_REDTEAM", "agent_name": agent_name},
                "lock_rt_offboard",
            )
        elif r_status == "CLAIMING_DISCOVERY":
            if not run_id:
                raise ValueError("Pass 2 bundle missing run_id.")
            prop_owner = str(latest_run.get("proposer_agent") or job.get("proposer_agent") or "")
            if not prop_owner.strip() or prop_owner.strip().casefold() == agent_name.strip().casefold():
                raise RuntimeError(
                    f"Reviewer independence violation on {run_id}: Pass 2 agent '{agent_name}' matches proposer_agent."
                )
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AWAITING_AUDIT", "agent_name": prop_owner},
                "adv_p1",
            )
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AUDITING_REDTEAM", "agent_name": agent_name},
                "lock_rt",
            )
        elif r_status == "AWAITING_AUDIT":
            if not run_id:
                raise ValueError("Pass 2 bundle missing run_id.")
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AUDITING_REDTEAM", "agent_name": agent_name},
                "lock_rt",
            )
        elif r_status in {"STAGE_B_PACK_READY", "PR_OPENED"} and job.get("open_draft_pr"):
            if has_article and not latest_run.get("article_saved"):
                raise RuntimeError("The ready run has no saved Word Story. Refusing to open an incomplete PR.")
            pr_res = mcp.call_tool(
                "open_case_pull_request",
                {"run_id": run_id, "agent_name": agent_name, "draft": bool(job.get("draft", True))},
                "pr_existing",
            )
            return {
                "ok": True,
                "stage": stage,
                "run_id": run_id,
                "next_status": "PR_OPENED",
                "uploaded_scans": 0,
                "citation_count": len(citations),
                "pull_request": pr_res,
            }
        elif r_status != "AUDITING_REDTEAM":
            raise RuntimeError(f"Run {run_id} status is '{r_status}', expected AWAITING_AUDIT or AUDITING_REDTEAM.")

    if auth_target_id and auth_target_id != target_id:
        citations, texts = remap_target_id(target_id, auth_target_id, citations, texts)
        target_id = auth_target_id

    if prov_block is not None and auth_block is not None and prov_block != auth_block:
        citations, scans_map, texts = remap_block_prefix(
            prov_block, auth_block, citations, scans_map, texts, work_dir / "remapped"
        )

    by_id = {str(c["id"]): c for c in citations}
    uploaded_count, r2_manifest_entries = mcp.upload_scans_chunked(case_slug, by_id, scans_map, chunk_size=6)

    # Inherit content-addressed R2 paths (`.<sha256>.webp`) already upserted in D1
    # by earlier multi-volume shards (`part1..partN-1`) or Pass 1 when not in `scans_map`.
    for cid, cit in by_id.items():
        if cid in scans_map:
            continue
        scan_obj = cit.get("scan")
        if not isinstance(scan_obj, dict) or not scan_obj.get("hosted_path"):
            continue
        prior_r2_path = existing_scan_paths.get(cid)
        if prior_r2_path:
            scan_obj["hosted_path"] = prior_r2_path

    # Rewrite legacy `/scans/{case_slug}/{cid}.webp` paths across ALL Markdown deliverables
    # (covering both newly uploaded scans in `scans_map` and inherited D1 paths).
    for cid, cit in by_id.items():
        legacy_path = f"/scans/{case_slug}/{cid}.webp"
        uploaded_path = (cit.get("scan") or {}).get("hosted_path")
        if uploaded_path and uploaded_path != legacy_path:
            for name, body in texts.items():
                if body and name.endswith(".md"):
                    texts[name] = body.replace(legacy_path, uploaded_path)

    if repo_dir and texts["claims.json"]:
        base_manifest: Dict[str, Any] = _load_repo_r2_manifest(repo_dir)

        for c in citations:
            scan_obj = c.get("scan")
            hosted = scan_obj.get("hosted_path") if isinstance(scan_obj, dict) else None
            if not hosted:
                continue
            norm_h = "/" + str(hosted).lstrip("/")
            if norm_h not in r2_manifest_entries and norm_h not in base_manifest:
                r2_manifest_entries[norm_h] = mcp.fetch_public_scan_entry(norm_h)

        assert_bundle_public_hygiene(texts, citations)
        texts["claims.json"] = reconcile_and_validate_claims(
            claims_raw=texts["claims.json"],
            case_md_raw=texts["case.md"],
            citations=citations,
            role=role,
            case_slug=case_slug,
            target_id=target_id,
            block_number=auth_block,
            provisional_block=prov_block,
            r2_entries=r2_manifest_entries,
            repo_dir=repo_dir,
            stage_root=work_dir / "preupsert_val",
            extra_docs=texts,
            run_full_submission_validator=(stage == "pass2" and planned_next_status == "STAGE_B_PACK_READY"),
        )

    # Chunk `upsert_citations` (<= 25 per Worker invocation) to avoid 60+ sequential R2 `.head()` calls in one request.
    upsert_chunk_size = 25
    for offset in range(0, len(citations), upsert_chunk_size):
        cit_slice = citations[offset:offset + upsert_chunk_size]
        req_tag = "upsert" if len(citations) <= upsert_chunk_size else f"upsert_{offset // upsert_chunk_size + 1}"
        mcp.call_tool(
            "upsert_citations",
            {
                "target_id": target_id,
                "run_id": run_id,
                "agent_name": agent_name,
                "role": role,
                "citations": cit_slice,
            },
            req_tag,
        )

    next_status = str(job.get("next_status") or ("AWAITING_AUDIT" if stage == "pass1" else "STAGE_B_PACK_READY"))
    adv_args: Dict[str, Any] = {"run_id": run_id, "next_status": next_status, "agent_name": agent_name}
    if texts["dossier.md"]:
        adv_args["dossier_markdown"] = texts["dossier.md"]
    if texts["case.md"]:
        adv_args["case_markdown"] = texts["case.md"]
    if has_article:
        adv_args["article_markdown"] = texts["article.md"]
    if texts["monograph.md"]:
        adv_args["monograph_markdown"] = texts["monograph.md"]
    if texts["audit_report.md"]:
        adv_args["audit_report_markdown"] = texts["audit_report.md"]
    if texts["oed_slips.md"]:
        adv_args["oed_slips_markdown"] = texts["oed_slips.md"]
    if texts["claims.json"]:
        adv_args["claims_json"] = json.loads(texts["claims.json"])
    if texts["prior_art_baselines.json"]:
        adv_args["prior_art_baselines"] = json.loads(texts["prior_art_baselines.json"])
    if texts["corpus_search_summary.json"]:
        adv_args["corpus_search_summary"] = json.loads(texts["corpus_search_summary.json"])
    if job.get("best_verified_year") is not None:
        adv_args["best_verified_year"] = int(job["best_verified_year"])
    if job.get("notes"):
        adv_args["notes"] = job["notes"]

    adv_res = mcp.call_tool("save_run_artifacts_and_advance", adv_args, "advance")
    if has_article and not adv_res.get("article_saved"):
        raise RuntimeError("Worker did not confirm Word Story storage. Check the Worker migration before retrying.")
    pr_res = None
    if job.get("open_draft_pr") and next_status == "STAGE_B_PACK_READY":
        pr_open_args: Dict[str, Any] = {
            "run_id": run_id,
            "agent_name": agent_name,
            "draft": bool(job.get("draft", True)),
        }
        pr_res = mcp.call_tool("open_case_pull_request", pr_open_args, "pr")

    return {
        "ok": True,
        "stage": stage,
        "run_id": run_id,
        "next_status": next_status,
        "uploaded_scans": uploaded_count,
        "citation_count": len(citations),
        "advance": adv_res,
        "pull_request": pr_res,
    }


def parse_outbox_filename_meta(name: str) -> Tuple[Optional[str], int, int]:
    """Extract `(entity_key, stage_rank, volume_rank)` from outbox filenames so:
    1) Recoverable `failed/` items can be matched to their target/slug and ordered
       causally (`claim_pass1` -> `pass1 part1..final` -> `lock_pass2` -> `pass2 part1..final` -> `open_pr`).
    2) If any volume fails for an `entity_key` (`slug` or `target_id`), downstream
       items for that same case stay in `dragnet_outbox/` instead of cascading into `failed/`.
    """
    editorial = re.fullmatch(r"editorial__([a-z0-9][a-z0-9-]{0,47})\.outbox\.json", name)
    if editorial:
        return "editorial-" + editorial.group(1), 7, 0

    m_claim = re.search(r"claim__([A-Za-z0-9-]+)\.outbox\.json$", name, re.IGNORECASE)
    if m_claim:
        raw_k = m_claim.group(1)
        key = raw_k.upper() if raw_k.upper().startswith("TGT-") else raw_k.lower()
        return key, 0, 0

    m_p1 = re.search(
        r"pass1__(?:[A-Za-z0-9-]+__)?([a-z0-9-]+?)(?:__(part(\d+)|final(?:_v\d+)?))?\.dragnet\.zip$",
        name,
        re.IGNORECASE,
    )
    if m_p1:
        slug = m_p1.group(1).lower()
        vol = int(m_p1.group(3)) if m_p1.group(3) else 999
        return slug, 1, vol

    m_lock = re.search(r"lock(?:_pass2)?__(?:RUN-\d+-)?([a-z0-9-]+)\.outbox\.json$", name, re.IGNORECASE)
    if m_lock:
        return m_lock.group(1).lower(), 2, 0

    m_p2 = re.search(
        r"pass2__(?:RUN-\d+-|TGT-[0-9]{3}__)?([a-z0-9-]+?)(?:__(part(\d+)|final(?:_v\d+)?))?\.dragnet\.zip$",
        name,
        re.IGNORECASE,
    )
    if m_p2:
        slug = m_p2.group(1).lower()
        vol = int(m_p2.group(3)) if m_p2.group(3) else 999
        return slug, 3, vol

    m_sp = re.search(r"slippack__([A-Za-z0-9_-]+)\.(?:slippack|dragnet)\.zip$", name, re.IGNORECASE)
    if m_sp:
        return f"slippack-{m_sp.group(1).lower()}", 5, 0

    m_ap = re.search(r"articlepack__([A-Za-z0-9_-]+)\.(?:articlepack|dragnet)\.zip$", name, re.IGNORECASE)
    if m_ap:
        return f"articlepack-{m_ap.group(1).lower()}", 6, 0

    m_am = re.search(r"(?:^|article__)([a-z0-9-]+)\.article\.md$", name, re.IGNORECASE)
    if m_am:
        return m_am.group(1).lower(), 6, 0

    m_pr = re.search(r"(?:open_)?pr__RUN-(\d+)-([a-z0-9-]+)\.outbox\.json$", name, re.IGNORECASE)
    if m_pr:
        return m_pr.group(2).lower(), 4, 0

    return None, 9, 999


def list_drive_folder_items(drive, folder_id: str) -> List[Dict[str, Any]]:
    query = (
        f"'{folder_id}' in parents and trashed = false and "
        f"mimeType != 'application/vnd.google-apps.folder'"
    )
    items: List[Dict[str, Any]] = []
    page_token: Optional[str] = None
    while True:
        resp = drive.files().list(
            q=query,
            orderBy="createdTime asc",
            pageSize=100,
            pageToken=page_token,
            fields="nextPageToken,files(id, name, createdTime, size, description)",
        ).execute()
        for f in resp.get("files", []):
            if str(f.get("name", "")).lower().endswith(
                (".dragnet.zip", ".outbox.json", ".slippack.zip", ".articlepack.zip", ".article.md")
            ):
                items.append(f)
        page_token = resp.get("nextPageToken")
        if not page_token:
            break
    return items


def build_drive_service(sa_json_raw: str):
    from google.oauth2 import service_account
    from googleapiclient.discovery import build

    info = json.loads(sa_json_raw)
    creds = service_account.Credentials.from_service_account_info(info, scopes=DRIVE_SCOPES)
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def configured_folder(drive, setting: str, name: str, parent: Optional[str] = None) -> str:
    folder_id = os.environ.get(setting, "").strip()
    if folder_id:
        return folder_id
    query = f"trashed = false and mimeType = 'application/vnd.google-apps.folder' and name = '{name}'"
    if parent:
        query += f" and '{parent}' in parents"
    response = drive.files().list(q=query, fields="nextPageToken,files(id)", pageSize=2).execute()
    folders = response.get("files", [])
    if len(folders) != 1 or response.get("nextPageToken"):
        raise ValueError(f"Could not uniquely locate {name}. Configure {setting} for this Drive.")
    return folders[0]["id"]


def move_and_stamp_drive_file(
    drive,
    file_id: str,
    new_parent: str,
    metadata_note: Dict[str, Any],
) -> None:
    cur = drive.files().get(fileId=file_id, fields="id, parents").execute()
    cur_parents = [p for p in (cur.get("parents") or []) if p != new_parent]
    desc = json.dumps(metadata_note, ensure_ascii=False)[:1500]

    update_kwargs: Dict[str, Any] = {
        "fileId": file_id,
        "body": {"description": desc},
        "fields": "id, parents",
    }
    if new_parent not in (cur.get("parents") or []):
        update_kwargs["addParents"] = new_parent
    if cur_parents:
        update_kwargs["removeParents"] = ",".join(cur_parents)

    drive.files().update(**update_kwargs).execute()


def append_step_summary(line: str) -> None:
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
    if summary_path:
        try:
            with Path(summary_path).open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            pass


def download_drive_file(drive, file_id: str, dest: Path) -> None:
    from googleapiclient.http import MediaIoBaseDownload

    req = drive.files().get_media(fileId=file_id)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as fh:
        downloader = MediaIoBaseDownload(fh, req)
        done = False
        while not done:
            _, done = downloader.next_chunk()


AUTO_RECOVERABLE_MARKERS = (
    "not found in d1 targets table",
    "unknown target_id",
    "target '",
) + TRANSIENT_ERROR_MARKERS


def requeue_recoverable_failed_items(
    drive,
    mcp: McpBatchClient,
    failed_id: str,
    outbox_id: str,
    auto_only: bool = False,
) -> int:
    failed_items = list_drive_folder_items(drive, failed_id)
    if not failed_items:
        return 0
    status_cache: Dict[str, str] = {}
    requeued = 0
    for f in failed_items:
        fname = str(f["name"])
        fid = str(f["id"])
        desc_lower = str(f.get("description") or "").lower()
        if auto_only and not any(m in desc_lower for m in AUTO_RECOVERABLE_MARKERS):
            continue
        entity_key, _, _ = parse_outbox_filename_meta(fname)
        if entity_key and not entity_key.startswith("editorial-"):
            if entity_key not in status_cache:
                try:
                    brief = mcp.call_tool("get_target_brief", {"slug_or_id": entity_key}, f"rq_{entity_key}")
                    status_cache[entity_key] = str((brief.get("target") or {}).get("status") or "")
                except Exception:
                    status_cache[entity_key] = ""
            if status_cache[entity_key] in TERMINAL_TARGET_STATUSES:
                print(
                    f"Skipping failed item {fname} (target '{entity_key}' already in '{status_cache[entity_key]}').",
                    flush=True,
                )
                continue
        move_and_stamp_drive_file(drive, fid, outbox_id, {"requeued": True, "file": fname})
        print(f"Requeued {fname} ({fid}) from failed/ -> dragnet_outbox/.", flush=True)
        append_step_summary(f"- **REQUEUED** `{fname}` from `failed/`")
        requeued += 1
    return requeued


def select_outbox_bundle(items: List[Dict[str, Any]], name: str) -> List[Dict[str, Any]]:
    matches = [item for item in items if item.get("name") == name]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one pending outbox item named {name!r}; found {len(matches)}.")
    return matches


def main() -> int:
    ap = argparse.ArgumentParser(description="Poll Google Drive dragnet_outbox and ingest into MCP")
    ap.add_argument("--max-jobs", type=int, default=40)
    ap.add_argument("--repo-dir", default=".")
    ap.add_argument("--requeue-failed", action="store_true", help="Requeue non-terminal items from failed/ before polling")
    ap.add_argument("--bundle-name", help="Process only this exact pending filename; do not requeue failures")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()

    if args.self_test:
        cits, scans, txts = remap_block_prefix(
            6300,
            6400,
            [
                {
                    "id": "CERT-6300-304",
                    "slug": "cert-6300-304",
                    "case_slug": "slumgullion",
                    "headword": "slumgullion",
                    "attested_form": "GULLION",
                    "record_type": "contextual_evidence",
                    "verification_level": "agent_verified",
                    "publication_year": 1808,
                    "publication_date": "1808",
                    "sort_date": "1808-01-01",
                    "author": "John Jamieson",
                    "title": "An Etymological Dictionary of the Scottish Language, Vol. I",
                    "publication": "Edinburgh: University Press",
                    "page_or_column": "sig. 3Y3v",
                    "short_gloss": "Lowland Scots quagmire.",
                    "source_url": "https://archive.org/details/etymologicaldict01jami/page/n615/mode/1up",
                }
            ],
            {},
            {"case.md": "CERT-6300-304", "claims.json": '{"case_number": "Case 6300", "id": "CLM-6300-001"}'},
            Path("scratch/test_poller_remap"),
        )
        shutil.rmtree("scratch/test_poller_remap", ignore_errors=True)
        norm = normalize_citation_for_worker(cits[0], "redteam")
        assert_astro_citation_fields([norm])
        assert norm["id"] == "CERT-6400-304" and txts["case.md"] == "CERT-6400-304"
        assert norm["date_display"] == "1808"
        assert norm["source_archive"] == "Internet Archive"
        assert norm["page_and_column"] == "sig. 3Y3v"
        assert norm["source_publication"].split("(")[0].strip() == (
            "John Jamieson, An Etymological Dictionary of the Scottish Language, Vol. I"
        )
        assert parse_outbox_filename_meta("03_pass1__TGT-006__hornswoggle__part3.dragnet.zip") == ("hornswoggle", 1, 3)
        assert parse_outbox_filename_meta("04_pass1__TGT-006__hornswoggle__final.dragnet.zip") == ("hornswoggle", 1, 999)
        assert parse_outbox_filename_meta("05_lock_pass2__RUN-6600-hornswoggle.outbox.json") == ("hornswoggle", 2, 0)
        assert parse_outbox_filename_meta("09_pass2__RUN-6600-hornswoggle__final.dragnet.zip") == ("hornswoggle", 3, 999)
        assert parse_outbox_filename_meta("slippack__rt50k_wave2.slippack.zip") == ("slippack-rt50k_wave2", 5, 0)
        assert parse_outbox_filename_meta("articlepack__wave1.articlepack.zip") == ("articlepack-wave1", 6, 0)
        assert parse_outbox_filename_meta("gimmick.article.md") == ("gimmick", 6, 0)
        assert parse_outbox_filename_meta("article__gandy-dancer.article.md") == ("gandy-dancer", 6, 0)
        assert parse_outbox_filename_meta("09_pass2__TGT-159__son-of-a-gun__part2.dragnet.zip") == ("son-of-a-gun", 3, 2)
        name = "pass2__TGT-159__son-of-a-gun__final_v2.dragnet.zip"
        assert parse_outbox_filename_meta(name) == ("son-of-a-gun", 3, 999)
        assert parse_outbox_filename_meta("pass2__OTHER__son-of-a-gun__final.dragnet.zip") == (None, 9, 999)
        for alias in ("pass1", "pass1_discovery", "pass1_discovery_bundle", "proposer"):
            assert normalize_bundle_stage(alias) == "pass1"
        for alias in ("pass2", "pass2_redteam", "pass2_audit_bundle", "redteam"):
            assert normalize_bundle_stage(alias) == "pass2"
        assert normalize_bundle_stage("slip_pack") == "slip_pack"
        assert normalize_bundle_stage("article_pack") == "article_pack"
        item = {"name": name}
        assert select_outbox_bundle([{"name": name + ".bak"}, item], name) == [item]
        for invalid in ([], [item, item]):
            try:
                select_outbox_bundle(invalid, name)
            except ValueError:
                pass
            else:
                raise AssertionError("Scoped polling must fail closed on missing or duplicate filenames")
        print("POLLER_V2_5_SELF_TEST_PASSED (Multi-volume R2 SHA-256 sync + R2 retry + circuit breaker)")
        return 0

    sa_raw = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
    mcp_key = os.environ.get("DRAGNET_MCP_KEY", "").strip()
    if not sa_raw or not mcp_key:
        print("Skipping poll: GOOGLE_SERVICE_ACCOUNT_JSON or DRAGNET_MCP_KEY is not configured yet.")
        return 0

    mcp_url = os.environ.get("DRAGNET_MCP_URL", DEFAULT_MCP_URL)
    drive = build_drive_service(sa_raw)
    outbox_id = configured_folder(drive, "DRAGNET_OUTBOX_FOLDER_ID", "dragnet_outbox")
    processed_id = configured_folder(drive, "DRAGNET_PROCESSED_FOLDER_ID", "processed", outbox_id)
    failed_id = configured_folder(drive, "DRAGNET_FAILED_FOLDER_ID", "failed", outbox_id)
    mcp = McpBatchClient(mcp_url, mcp_key)

    append_step_summary("### DRAgNEt Google Drive Outbox Ingest Summary\n")
    if not args.bundle_name:
        requeue_recoverable_failed_items(drive, mcp, failed_id, outbox_id, auto_only=not args.requeue_failed)

    candidates = list_drive_folder_items(drive, outbox_id)
    if args.bundle_name:
        candidates = select_outbox_bundle(candidates, args.bundle_name)
    if not candidates:
        print("Outbox empty (0 pending .dragnet.zip or .outbox.json items).", flush=True)
        return 0

    # Sort chronologically by createdTime while enforcing causal stage/volume tie-breaking per case.
    def _sort_key(item: Dict[str, Any]) -> Tuple[int, int, str, str]:
        _, stage_rank, vol_rank = parse_outbox_filename_meta(str(item.get("name", "")))
        ctime = str(item.get("createdTime") or "")
        return (stage_rank if not ctime else 0, 0, ctime, f"{stage_rank:02d}_{vol_rank:04d}_{item.get('name', '')}")

    # Group per case/entity in causal `(stage_rank, vol_rank, createdTime)` order while preserving cross-case arrival order.
    entity_first_seen: Dict[str, str] = {}
    for item in candidates:
        ekey, _, _ = parse_outbox_filename_meta(str(item.get("name", "")))
        ctime = str(item.get("createdTime") or "")
        if ekey and (ekey not in entity_first_seen or ctime < entity_first_seen[ekey]):
            entity_first_seen[ekey] = ctime

    def _causal_sort_key(item: Dict[str, Any]) -> Tuple[str, str, int, int, str, str]:
        fname = str(item.get("name", ""))
        ctime = str(item.get("createdTime") or "")
        ekey, stage_rank, vol_rank = parse_outbox_filename_meta(fname)
        if ekey:
            return (entity_first_seen[ekey], ekey, stage_rank, vol_rank, ctime, fname)
        return (ctime, "", stage_rank, vol_rank, ctime, fname)

    candidates.sort(key=_causal_sort_key)

    repo_dir = Path(args.repo_dir).resolve()
    failures = 0
    blocked_entities: Set[str] = set()

    for item in candidates[: args.max_jobs]:
        fid = item["id"]
        fname = item["name"]
        ekey, _, _ = parse_outbox_filename_meta(fname)
        if ekey and ekey in blocked_entities:
            print(
                f"Deferring {fname} ({fid}) in dragnet_outbox/: earlier item for '{ekey}' failed in this run.",
                flush=True,
            )
            append_step_summary(f"- **DEFERRED** `{fname}` (waiting on earlier `{ekey}` fix)")
            continue

        stage_dir = Path("scratch/poller_job") / fid
        shutil.rmtree(stage_dir, ignore_errors=True)
        stage_dir.mkdir(parents=True, exist_ok=True)
        local_path = stage_dir / fname
        ingested_ok = False
        result: Dict[str, Any] = {}
        try:
            print(f"Downloading outbox item {fname} ({fid})...", flush=True)
            download_drive_file(drive, fid, local_path)
            result = process_local_bundle(local_path, mcp, repo_dir, stage_dir / "unpack")
            ingested_ok = True
            if result.get("pr_url"):
                append_step_summary(f"- **DRAFT PR** {result['pr_url']}")
            move_and_stamp_drive_file(drive, fid, processed_id, result)
            print(f"Processed {fname}: {json.dumps(result)}", flush=True)
            append_step_summary(
                f"- **PROCESSED** `{fname}` -> `{result.get('run_id') or result.get('status')}` "
                f"(`{result.get('next_status', 'claimed')}`)"
            )
        except Exception as exc:
            err_msg = str(exc)
            if ingested_ok:
                print(
                    f"WARNING: {fname} synced to MCP ({json.dumps(result)}), "
                    f"but Drive move/stamp returned: {err_msg}",
                    file=sys.stderr,
                    flush=True,
                )
                append_step_summary(f"- **SYNCED (Drive move warning)** `{fname}`: {err_msg}")
            else:
                failures += 1
                if ekey:
                    blocked_entities.add(ekey)
                print(f"ERROR processing {fname}: {err_msg}", file=sys.stderr, flush=True)
                append_step_summary(f"- **FAILED** `{fname}`: `{err_msg[:300]}`")
                try:
                    move_and_stamp_drive_file(drive, fid, failed_id, {"ok": False, "file": fname, "error": err_msg})
                except Exception as move_err:
                    print(f"Failed to quarantine {fname}: {move_err}", file=sys.stderr, flush=True)
        finally:
            shutil.rmtree(stage_dir, ignore_errors=True)

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
