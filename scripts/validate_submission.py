#!/usr/bin/env python3
"""
validate_submission.py (DRAgNEt v3 + Claim Architecture v1.0 + Article View v4.3.1)
-----------------------------------------------------------------------------------
Automated Astro case frontmatter, structural, cross-reference, rights-boundary, reprint-stemma, claim-graph,
article-hygiene, and sanitization validator.
Uses PyYAML when installed and falls back cleanly to pure Python 3 stdlib on machines
without PyYAML (such as fresh Windows or bare CI Python installations).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Sequence

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import validate_claims  # noqa: E402
from source_checks import printed_date_verified

try:
    import yaml  # type: ignore
except ImportError:
    yaml = None

ROOT = SCRIPTS_DIR.parent
CASES_DIR = ROOT / "src" / "content" / "cases"
ARTICLES_DIR = ROOT / "src" / "content" / "articles"
LEDGERS_DIR = ROOT / "public" / "ledgers"
CLAIMS_DIR = ROOT / "public" / "claims"
PUBLIC_DIR = ROOT / "public"

VALID_RECORD_TYPES = {"attestation", "contextual_evidence", "hypothesis", "rejected_lead"}
VALID_VER_LEVELS = {"discovered", "agent_verified", "human_verified", "externally_recognized"}
VALID_PUBLICATION_STATUSES = {
    "working_paper",
    "manuscript_in_preparation",
    "under_review",
    "published_article",
    "dictionary_submitted",
}
REQUIRED_ASTRO_TOP_STRINGS = (
    "title",
    "subtitle",
    "headword",
    "targetId",
    "caseNumber",
    "ledgerSlug",
    "publicationStatusNote",
    "priorArtSummary",
)
REQUIRED_REUSE_KIT_KEYS = (
    "wikipediaPrimaryRef",
    "wikipediaGuidance",
    "wiktionaryQuote",
    "adsLDispatch",
    "oedSlipSummary",
)
VERIFIED_LEVELS = {"agent_verified", "human_verified", "externally_recognized"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024

WORKSPACE_LEAK_RE = re.compile(
    validate_claims.WORKSPACE_LEAK_RE.pattern + r"|artifacts[/]file[_]generation",
    re.IGNORECASE,
)
RAW_SCORE_RE = re.compile(r"\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity)\s*=\s*\d\.\d{3,4}\b", re.IGNORECASE)
DECIMAL_YEAR_RE = re.compile(r"(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)", re.IGNORECASE)
CERT_ID_RE = re.compile(r"\bCERT-\d{3,}-\d{3}[A-Za-z]?\b")
CERT_ID_EXACT_RE = re.compile(r"^CERT-\d{3,}-\d{3}[A-Za-z]?$")
CLAIM_ID_FIND_RE = re.compile(r"\bCLM-\d{3,}-\d{3}\b")
INLINE_CERT_URL_RE = re.compile(r"/citations/(cert-\d{3,}-\d{3}[a-z]?)/", re.IGNORECASE)
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def extract_frontmatter_fallback(fm_text: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    current_list_key: str | None = None
    for line in fm_text.splitlines():
        m = re.match(r"^([A-Za-z0-9_]+):\s*(.*)$", line)
        if m:
            key, val = m.group(1), m.group(2).strip()
            if not val:
                current_list_key = key
                out[key] = []
                continue
            current_list_key = None
            if val.startswith("[") and val.endswith("]"):
                inner = val[1:-1].strip()
                items: list[str] = []
                if inner:
                    for part in inner.split(","):
                        p = part.strip()
                        if (p.startswith("'") and p.endswith("'")) or (p.startswith('"') and p.endswith('"')):
                            p = p[1:-1].replace("''", "'")
                        if p:
                            items.append(p)
                out[key] = items
                continue
            if (val.startswith("'") and val.endswith("'")) or (val.startswith('"') and val.endswith('"')):
                val = val[1:-1].replace("''", "'")
            out[key] = val
        elif current_list_key and re.match(r"^\s*-\s+", line):
            item = re.sub(r"^\s*-\s+", "", line).strip()
            if not item.endswith(":") and ":" not in item:
                if (item.startswith("'") and item.endswith("'")) or (item.startswith('"') and item.endswith('"')):
                    item = item[1:-1].replace("''", "'")
                out[current_list_key].append(item)
    return out


def validate_astro_case_frontmatter(
    fm: dict[str, Any],
    raw_fm_text: str,
    label: str,
    valid_cert_ids: set[str] | None = None,
) -> list[str]:
    """Mirror Astro's `src/content.config.ts` schema so missing fields fail pre-PR."""
    errors: list[str] = []
    if yaml is None:
        required_top_keys = (
            *REQUIRED_ASTRO_TOP_STRINGS,
            "publicationStatus",
            "pubDate",
            "earliestKnownAttestation",
            "earliestNewDiscovery",
            "establishedFacts",
            "originHypothesis",
            "chronologyTimeline",
            "featuredScanIds",
            "rejectedLeadIds",
            "reuseKit",
        )
        for key in required_top_keys:
            if not re.search(rf"^{re.escape(key)}:(?:[ \t]|$)", raw_fm_text, re.MULTILINE):
                errors.append(f"{label}: Missing required Astro frontmatter field '{key}'")
        pub_status = str(fm.get("publicationStatus") or "").strip()
        if pub_status and pub_status not in VALID_PUBLICATION_STATUSES:
            errors.append(f"{label}: Invalid Astro frontmatter publicationStatus {pub_status!r}")
        if re.search(r"^reuseKit:(?:[ \t]|$)", raw_fm_text, re.MULTILINE):
            for rk in REQUIRED_REUSE_KIT_KEYS:
                block_match = re.search(
                    rf"^[ \t]+{re.escape(rk)}:(?:[ \t]*(?!['\"]{{2}}[ \t]*$)\S|[ \t]*\r?\n[ \t]{{3,}}\S)",
                    raw_fm_text,
                    re.MULTILINE,
                )
                flow_match = re.search(
                    rf"^reuseKit:[ \t]*\{{.*['\"]?{re.escape(rk)}['\"]?[ \t]*:[ \t]*(?!['\"]{{2}}[ \t]*[,}}])\S",
                    raw_fm_text,
                    re.MULTILINE,
                )
                if not (block_match or flow_match):
                    errors.append(f"{label}: Missing or empty Astro frontmatter field 'reuseKit.{rk}'")
        return errors

    for key in REQUIRED_ASTRO_TOP_STRINGS:
        val = fm.get(key)
        if not isinstance(val, str) or not val.strip():
            errors.append(f"{label}: Missing or empty required Astro frontmatter string '{key}'")

    pub_status = fm.get("publicationStatus")
    if pub_status not in VALID_PUBLICATION_STATUSES:
        errors.append(
            f"{label}: Astro frontmatter 'publicationStatus' must be one of {sorted(VALID_PUBLICATION_STATUSES)} (got {pub_status!r})"
        )

    for date_key, required in (("pubDate", True), ("updatedDate", False)):
        dval = fm.get(date_key)
        if dval is None:
            if required:
                errors.append(f"{label}: Missing required Astro frontmatter date '{date_key}'")
            continue
        if isinstance(dval, (dt.date, dt.datetime)):
            continue
        if isinstance(dval, str) and dval.strip():
            try:
                dt.date.fromisoformat(dval.strip()[:10])
                continue
            except ValueError:
                pass
        errors.append(f"{label}: Astro frontmatter '{date_key}' must be an ISO date (got {dval!r})")

    for url_key in ("authorOrcid", "reviewUrl", "pdfUrl"):
        uval = fm.get(url_key)
        if uval is not None and (not isinstance(uval, str) or not uval.startswith(("https://", "http://"))):
            errors.append(f"{label}: Astro frontmatter '{url_key}' must be a valid http(s) URL")

    for opt_list_key in ("relatedForms", "keywords", "openQuestions"):
        if opt_list_key in fm and fm[opt_list_key] is not None:
            lval = fm[opt_list_key]
            if not isinstance(lval, list) or not all(isinstance(x, str) for x in lval):
                errors.append(f"{label}: Astro frontmatter '{opt_list_key}' must be a list of strings")

    eka = fm.get("earliestKnownAttestation")
    if not isinstance(eka, dict):
        errors.append(f"{label}: Missing required Astro frontmatter object 'earliestKnownAttestation'")
    else:
        for subk in ("form", "dateDisplay", "source", "citedIn", "url"):
            sval = eka.get(subk)
            if not isinstance(sval, str) or not sval.strip():
                errors.append(f"{label}: Astro frontmatter 'earliestKnownAttestation.{subk}' must be a non-empty string")
        if isinstance(eka.get("url"), str) and not eka["url"].startswith(("https://", "http://")):
            errors.append(f"{label}: Astro frontmatter 'earliestKnownAttestation.url' must be a valid http(s) URL")
        yr = eka.get("year")
        if not isinstance(yr, (int, float)) or isinstance(yr, bool):
            errors.append(f"{label}: Astro frontmatter 'earliestKnownAttestation.year' must be a number")

    end = fm.get("earliestNewDiscovery")
    if not isinstance(end, dict):
        errors.append(f"{label}: Missing required Astro frontmatter object 'earliestNewDiscovery'")
    else:
        for subk in ("form", "dateDisplay", "source", "location", "antedatingSummary", "archiveUrl", "certId"):
            sval = end.get(subk)
            if not isinstance(sval, str) or not sval.strip():
                errors.append(f"{label}: Astro frontmatter 'earliestNewDiscovery.{subk}' must be a non-empty string")
        if isinstance(end.get("archiveUrl"), str) and not end["archiveUrl"].startswith(("https://", "http://")):
            errors.append(f"{label}: Astro frontmatter 'earliestNewDiscovery.archiveUrl' must be a valid http(s) URL")
        yr = end.get("year")
        if not isinstance(yr, (int, float)) or isinstance(yr, bool):
            errors.append(f"{label}: Astro frontmatter 'earliestNewDiscovery.year' must be a number")

    ef = fm.get("establishedFacts")
    if not isinstance(ef, list) or not all(isinstance(x, str) and x.strip() for x in ef):
        errors.append(f"{label}: Missing or invalid required Astro frontmatter string list 'establishedFacts'")

    oh = fm.get("originHypothesis")
    if not isinstance(oh, dict):
        errors.append(f"{label}: Missing required Astro frontmatter object 'originHypothesis'")
    else:
        for subk in ("label", "summary", "boundaryNote"):
            sval = oh.get(subk)
            if not isinstance(sval, str) or not sval.strip():
                errors.append(f"{label}: Astro frontmatter 'originHypothesis.{subk}' must be a non-empty string")

    ct = fm.get("chronologyTimeline")
    if not isinstance(ct, list):
        errors.append(f"{label}: Missing required Astro frontmatter list 'chronologyTimeline'")
    else:
        for idx, row in enumerate(ct):
            if not isinstance(row, dict):
                errors.append(f"{label}: Astro frontmatter 'chronologyTimeline[{idx}]' must be an object")
                continue
            for subk in ("date", "form", "source", "note", "certId"):
                sval = row.get(subk)
                if not isinstance(sval, str) or not sval.strip():
                    errors.append(
                        f"{label}: Astro frontmatter 'chronologyTimeline[{idx}].{subk}' must be a non-empty string"
                    )

    for id_list_key in ("featuredScanIds", "rejectedLeadIds"):
        id_list = fm.get(id_list_key)
        if not isinstance(id_list, list) or not all(isinstance(x, str) and x.strip() for x in id_list):
            errors.append(f"{label}: Missing or invalid required Astro frontmatter string list '{id_list_key}'")
        else:
            for cid in id_list:
                if not CERT_ID_EXACT_RE.fullmatch(cid.strip()):
                    errors.append(f"{label}: Astro frontmatter '{id_list_key}' entry {cid!r} is not a valid CERT-* ID")
                elif valid_cert_ids is not None and cid.strip() not in valid_cert_ids:
                    errors.append(
                        f"{label}: Astro frontmatter '{id_list_key}' references '{cid}' which is absent from ledger"
                    )

    rk = fm.get("reuseKit")
    if not isinstance(rk, dict):
        errors.append(f"{label}: Missing required Astro frontmatter object 'reuseKit'")
    else:
        for subk in REQUIRED_REUSE_KIT_KEYS:
            sval = rk.get(subk)
            if not isinstance(sval, str) or not sval.strip():
                errors.append(f"{label}: Astro frontmatter 'reuseKit.{subk}' must be a non-empty string")

    return errors


def check_workspace_leaks(root_dir: Path = ROOT) -> list[str]:
    errors: list[str] = []
    wf_dir = root_dir / ".github" / "workflows"
    if wf_dir.exists():
        for workflow in sorted(wf_dir.glob("*.y*ml")):
            txt = workflow.read_text(encoding="utf-8")
            if validate_claims.find_workspace_or_drive_leak(txt) or WORKSPACE_LEAK_RE.search(txt):
                errors.append(f"Private workspace reference in {workflow.relative_to(root_dir)}")
    for folder in (root_dir / "src", root_dir / "docs", root_dir / "schemas"):
        if not folder.exists():
            continue
        for p in sorted(folder.rglob("*")):
            if "__pycache__" in p.parts:
                continue
            if p.is_file() and p.suffix.lower() in {".json", ".md", ".astro", ".ts", ".js", ".mjs", ".py"}:
                txt = p.read_text(encoding="utf-8", errors="ignore")
                hit = validate_claims.find_workspace_or_drive_leak(txt)
                if not hit:
                    m = WORKSPACE_LEAK_RE.search(txt)
                    hit = m.group(0) if m else None
                if hit:
                    errors.append(f"Workspace identifier/URL '{hit}' found in {p.relative_to(root_dir)}")
    for folder in (root_dir / "public", root_dir / "research-system"):
        if not folder.exists():
            continue
        for p in sorted(folder.rglob("*")):
            if "__pycache__" in p.parts:
                continue
            if p.is_file() and p.suffix.lower() in {".json", ".md", ".astro", ".ts", ".js", ".mjs", ".py"}:
                txt = p.read_text(encoding="utf-8", errors="ignore")
                m = WORKSPACE_LEAK_RE.search(txt)
                if m:
                    errors.append(f"Workspace identifier/URL '{m.group(0)}' found in {p.relative_to(root_dir)}")
    return errors


def load_r2_scan_manifest(public_dir: Path = PUBLIC_DIR) -> tuple[dict[str, dict[str, Any]], list[str]]:
    manifest: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    sha256_re = re.compile(r"^[a-f0-9]{64}$", re.IGNORECASE)

    base_path = public_dir / "data" / "r2-scan-manifest.json"
    if base_path.exists():
        try:
            base_data = json.loads(base_path.read_text(encoding="utf-8"))
            if not isinstance(base_data, dict):
                errors.append("r2-scan-manifest.json: Expected a JSON object")
            else:
                for k, v in base_data.items():
                    if not isinstance(v, dict) or not isinstance(v.get("sha256"), str) or not sha256_re.fullmatch(v["sha256"]):
                        errors.append(f"r2-scan-manifest.json [{k}]: Expected a SHA-256 digest")
                    else:
                        manifest[k] = v
        except Exception as exc:
            errors.append(f"r2-scan-manifest.json: Invalid JSON: {exc}")

    per_case_dir = public_dir / "data" / "r2-scan-manifests"
    if per_case_dir.is_dir():
        seen_per_case: dict[str, str] = {}
        for mf in sorted(per_case_dir.glob("*.json")):
            try:
                data = json.loads(mf.read_text(encoding="utf-8"))
            except Exception as exc:
                errors.append(f"r2-scan-manifests/{mf.name}: Invalid JSON: {exc}")
                continue
            if not isinstance(data, dict):
                errors.append(f"r2-scan-manifests/{mf.name}: Expected a JSON object")
                continue
            for k, v in data.items():
                if not isinstance(v, dict) or not isinstance(v.get("sha256"), str) or not sha256_re.fullmatch(v["sha256"]):
                    errors.append(f"r2-scan-manifests/{mf.name} [{k}]: Expected a SHA-256 digest")
                    continue
                prev = seen_per_case.get(k)
                if prev and prev != mf.name:
                    errors.append(f"r2-scan-manifests/{mf.name} [{k}]: Duplicate scan entry already defined in r2-scan-manifests/{prev}")
                seen_per_case[k] = mf.name
                manifest[k] = v

    return manifest, errors


def detect_reprint_cycles(reprint_parent_by_cert: dict[str, str]) -> list[list[str]]:
    cycles: list[list[str]] = []
    seen: set[str] = set()
    for start_id in sorted(reprint_parent_by_cert.keys()):
        visited: list[str] = []
        cur: str | None = start_id
        while cur and cur in reprint_parent_by_cert:
            if cur in visited:
                idx = visited.index(cur)
                loop = [*visited[idx:], cur]
                sig = "->".join(sorted(loop[:-1]))
                if sig not in seen:
                    seen.add(sig)
                    cycles.append(loop)
                break
            visited.append(cur)
            cur = reprint_parent_by_cert.get(cur)
    return cycles


def validate_ledger(
    ledger_path: Path,
    public_dir: Path = PUBLIC_DIR,
    r2_manifest: dict[str, dict[str, Any]] | None = None,
    reprint_edges_out: dict[str, str] | None = None,
    pending_reprint_targets_out: list[tuple[str, str, str]] | None = None,
    records_out: dict[str, dict[str, Any]] | None = None,
) -> tuple[set[str], int, list[str]]:
    errors: list[str] = []
    hosted_count = 0
    if r2_manifest is None:
        r2_manifest, manifest_errs = load_r2_scan_manifest(public_dir)
        errors.extend(manifest_errs)
    try:
        data = json.loads(ledger_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return set(), 0, [f"{ledger_path.name}: Invalid JSON: {exc}"]

    if data.get("schema_version") != "3.0":
        errors.append(f"{ledger_path.name}: Expected schema_version '3.0', got {data.get('schema_version')!r}")

    citations = data.get("citations")
    if not isinstance(citations, list) or not citations:
        return set(), 0, [f"{ledger_path.name}: Missing or empty 'citations' array"]

    seen_ids: set[str] = set()
    for c in citations:
        cid = str(c.get("id") or "")
        if not cid:
            errors.append(f"{ledger_path.name}: Citation record missing 'id'")
            continue
        if cid in seen_ids:
            errors.append(f"{ledger_path.name}: Duplicate citation id '{cid}'")
        seen_ids.add(cid)
        if records_out is not None:
            records_out[cid] = c

        try:
            printed_date_verified(c)
        except ValueError as exc:
            errors.append(f"{ledger_path.name}: {exc}")
        rt = c.get("record_type")
        if rt not in VALID_RECORD_TYPES:
            errors.append(f"{ledger_path.name} [{cid}]: Invalid record_type {rt!r}")

        vl = c.get("verification_level")
        if vl not in VALID_VER_LEVELS:
            errors.append(f"{ledger_path.name} [{cid}]: Invalid verification_level {vl!r}")

        if vl == "human_verified" and (not c.get("human_verified_by") or not c.get("human_verified_date")):
            errors.append(f"{ledger_path.name} [{cid}]: 'human_verified' requires human_verified_by and human_verified_date")

        if vl == "externally_recognized" and not c.get("external_recognition"):
            errors.append(f"{ledger_path.name} [{cid}]: 'externally_recognized' requires external_recognition")

        src_url = str(c.get("source_url") or "")
        if rt in {"attestation", "hypothesis"} and not src_url.startswith("https://"):
            errors.append(f"{ledger_path.name} [{cid}]: {rt} requires an https:// source_url (got {src_url!r})")

        if "reprint_of" in c and c["reprint_of"] is not None:
            rep = c["reprint_of"]
            if not isinstance(rep, str) or not rep.strip():
                errors.append(f"{ledger_path.name} [{cid}]: reprint_of must be a non-empty string or null")
            else:
                rep_s = rep.strip()
                if rep_s == cid:
                    errors.append(f"{ledger_path.name} [{cid}]: Self-referential reprint_of '{rep_s}' is forbidden")
                elif rep_s.upper().startswith("CERT-"):
                    if not CERT_ID_EXACT_RE.fullmatch(rep_s):
                        errors.append(f"{ledger_path.name} [{cid}]: Invalid CERT-* reprint_of identifier '{rep_s}'")
                    else:
                        if pending_reprint_targets_out is not None:
                            pending_reprint_targets_out.append((ledger_path.name, cid, rep_s))
                        if reprint_edges_out is not None:
                            reprint_edges_out[cid] = rep_s

        if "stemma_cluster_id" in c and c["stemma_cluster_id"] is not None:
            scid = c["stemma_cluster_id"]
            if not isinstance(scid, str) or not SLUG_RE.fullmatch(scid):
                errors.append(
                    f"{ledger_path.name} [{cid}]: stemma_cluster_id {scid!r} must be a lowercase kebab-case slug or null"
                )

        scan = c.get("scan") or {}
        hosted = scan.get("hosted_path")
        pub_yr = c.get("publication_year")
        if hosted:
            disk_path = public_dir / str(hosted).lstrip("/")
            r2_entry = None if disk_path.exists() else r2_manifest.get(str(hosted))
            if disk_path.exists():
                hosted_count += 1
                sz = disk_path.stat().st_size
                if sz > MAX_IMAGE_BYTES:
                    errors.append(f"{ledger_path.name} [{cid}]: Scan {hosted} exceeds 5 MB ({sz} bytes)")
            elif isinstance(r2_entry, dict) and isinstance(r2_entry.get("bytes"), int):
                hosted_count += 1
                sz = int(r2_entry["bytes"])
                if sz > MAX_IMAGE_BYTES:
                    errors.append(f"{ledger_path.name} [{cid}]: R2-hosted scan {hosted} exceeds 5 MB ({sz} bytes)")
            else:
                errors.append(f"{ledger_path.name} [{cid}]: Missing hosted scan file {hosted} (not in public/scans/, r2-scan-manifest.json, or r2-scan-manifests/)")
            if isinstance(pub_yr, int) and pub_yr > 1930 and scan.get("rights_cleared") is not True:
                errors.append(
                    f"{ledger_path.name} [{cid}]: Work published in {pub_yr} (> 1930) may not bundle hosted scan {hosted} without explicit rights_cleared=true"
                )

    return seen_ids, hosted_count, errors


def validate_case_file(
    md_path: Path,
    ledger_map: dict[str, set[str]],
    open_targets_by_id: dict[str, dict[str, Any]] | None = None,
    global_claim_status_by_id: dict[str, tuple[str, ...]] | None = None,
    enforce_astro_schema: bool = True,
) -> list[str]:
    errors: list[str] = []
    raw = md_path.read_text(encoding="utf-8")
    if not raw.startswith("---"):
        return [f"{md_path.name}: Missing YAML frontmatter"]
    parts = raw.split("---", 2)
    if len(parts) < 3:
        return [f"{md_path.name}: Unclosed YAML frontmatter"]

    if yaml is not None:
        try:
            fm = yaml.safe_load(parts[1]) or {}
        except Exception as exc:
            return [f"{md_path.name}: Invalid YAML frontmatter: {exc}"]
    else:
        fm = extract_frontmatter_fallback(parts[1])

    if not isinstance(fm, dict):
        return [f"{md_path.name}: YAML frontmatter must parse to a mapping object"]

    body = parts[2]
    ledger_slug = str(fm.get("ledgerSlug") or "")
    if ledger_slug not in ledger_map:
        errors.append(f"{md_path.name}: ledgerSlug {ledger_slug!r} has no matching public/ledgers/{ledger_slug}.json")
        return errors

    valid_ids = ledger_map[ledger_slug]
    if enforce_astro_schema:
        errors.extend(validate_astro_case_frontmatter(fm, parts[1], md_path.name, valid_ids))

    target_id = str(fm.get("targetId") or "")
    if not target_id:
        errors.append(f"{md_path.name}: Missing YAML frontmatter field 'targetId'")
    elif open_targets_by_id is not None and fm.get("publicationStatus") != "under_review":
        tgt = open_targets_by_id.get(target_id)
        if tgt is not None and (tgt.get("status") != "published_case" or tgt.get("case_slug") != md_path.stem):
            errors.append(
                f"{md_path.name}: open-questions.json targetId {target_id!r} must have status='published_case' and case_slug={md_path.stem!r} "
                f"(got status={tgt.get('status')!r}, case_slug={tgt.get('case_slug')!r})"
            )

    author_cit = str(fm.get("authorCitation") or "")
    if "," not in author_cit:
        errors.append(f"{md_path.name}: authorCitation {author_cit!r} must use 'Last, First' format")

    full_text = parts[1] + "\n" + body
    hygiene_hit = validate_claims.find_workspace_or_drive_leak(full_text)
    if not hygiene_hit:
        m_hyg = WORKSPACE_LEAK_RE.search(full_text)
        hygiene_hit = m_hyg.group(0) if m_hyg else None
    if hygiene_hit:
        errors.append(f"{md_path.name}: Disallowed workspace or Drive identifier '{hygiene_hit}' in Case Markdown")
    if RAW_SCORE_RE.search(full_text):
        errors.append(f"{md_path.name}: Contains raw 4-decimal harness score; remove uncalibrated string scores from public prose")
    if DECIMAL_YEAR_RE.search(full_text):
        m = DECIMAL_YEAR_RE.search(full_text)
        assert m is not None
        errors.append(f"{md_path.name}: Uses decimal years ({m.group(0)!r}); express antedatings in years, months, and days")

    referenced_ids = set(CERT_ID_RE.findall(full_text))
    for ref_id in sorted(referenced_ids):
        if ref_id not in valid_ids:
            errors.append(f"{md_path.name}: References citation '{ref_id}' which does not exist in {ledger_slug}.json")

    if global_claim_status_by_id is not None:
        referenced_claims = set(CLAIM_ID_FIND_RE.findall(full_text))
        for clm_id in sorted(referenced_claims):
            meta = global_claim_status_by_id.get(clm_id)
            if meta is None:
                errors.append(f"{md_path.name}: References claim '{clm_id}' which is absent from public/claims/*.json")
            elif meta[-1] != "active":
                errors.append(
                    f"{md_path.name}: References non-active claim '{clm_id}' (lifecycle_status={meta[-1]!r} in {meta[0]})"
                )

    return errors


def validate_article_file(
    md_path: Path,
    case_ledger_by_slug: dict[str, str],
    ledger_records_by_slug: dict[str, dict[str, dict[str, Any]]],
    global_claim_status_by_id: dict[str, tuple[str, ...]] | None = None,
) -> list[str]:
    label = f"articles/{md_path.name}"
    errors: list[str] = []
    raw = md_path.read_text(encoding="utf-8")
    if not raw.startswith("---"):
        return [f"{label}: Missing YAML frontmatter"]
    parts = raw.split("---", 2)
    if len(parts) < 3:
        return [f"{label}: Unclosed YAML frontmatter"]

    fm_raw, body = parts[1], parts[2]
    if yaml is not None:
        try:
            fm = yaml.safe_load(fm_raw) or {}
        except Exception as exc:
            return [f"{label}: Invalid YAML frontmatter: {exc}"]
    else:
        fm = extract_frontmatter_fallback(fm_raw)

    case_slug = str(fm.get("caseSlug") or "")
    if case_slug != md_path.stem:
        return [f"{label}: caseSlug {case_slug!r} must match filename slug {md_path.stem!r}"]

    ledger_slug = case_ledger_by_slug.get(case_slug)
    if not ledger_slug or ledger_slug not in ledger_records_by_slug:
        return [f"{label}: caseSlug {case_slug!r} has no matching Case File in src/content/cases/{case_slug}.md"]

    record_map = ledger_records_by_slug[ledger_slug]
    author_cit = str(fm.get("authorCitation") or "")
    if "," not in author_cit:
        errors.append(f"{label}: authorCitation {author_cit!r} must use 'Last, First' format")

    full_text = fm_raw + "\n" + body
    if RAW_SCORE_RE.search(full_text):
        errors.append(f"{label}: Contains raw 4-decimal harness score; remove uncalibrated string scores from public prose")
    if DECIMAL_YEAR_RE.search(full_text):
        m = DECIMAL_YEAR_RE.search(full_text)
        assert m is not None
        errors.append(f"{label}: Uses decimal years ({m.group(0)!r}); express antedatings in years, months, and days")

    body_certs = CERT_ID_RE.findall(body)
    if body_certs:
        errors.append(f"{label}: Article prose body contains raw citation ID '{body_certs[0]}'; use quiet /citations/cert-.../ links")
    body_claims = CLAIM_ID_FIND_RE.findall(body)
    if body_claims:
        errors.append(f"{label}: Article prose body contains raw claim ID '{body_claims[0]}'; keep CLM-* in frontmatter claimRefs")

    hero_id = str(fm.get("heroCertId") or "")
    if not hero_id:
        errors.append(f"{label}: Missing frontmatter field 'heroCertId'")
    elif hero_id not in record_map:
        errors.append(f"{label}: heroCertId '{hero_id}' does not exist in {ledger_slug}.json")
    else:
        hc = record_map[hero_id]
        if hc.get("verification_level") not in VERIFIED_LEVELS:
            errors.append(f"{label}: heroCertId '{hero_id}' must be verified")
        if not (hc.get("scan") or {}).get("hosted_path"):
            errors.append(f"{label}: heroCertId '{hero_id}' must have a hosted pre-1931 R2 scan")

    for fcid in fm.get("featuredCertIds") or []:
        if fcid not in record_map:
            errors.append(f"{label}: featuredCertIds entry '{fcid}' does not exist in {ledger_slug}.json")
        else:
            fc = record_map[fcid]
            if fc.get("verification_level") not in VERIFIED_LEVELS:
                errors.append(f"{label}: featuredCertIds entry '{fcid}' must be verified")
            if not (fc.get("scan") or {}).get("hosted_path"):
                errors.append(f"{label}: featuredCertIds entry '{fcid}' must have a hosted pre-1931 R2 scan")

    for cid in sorted(set(CERT_ID_RE.findall(fm_raw))):
        rec = record_map.get(cid)
        if rec is None:
            errors.append(f"{label}: Frontmatter references citation '{cid}' absent from {ledger_slug}.json")
        elif rec.get("verification_level") not in VERIFIED_LEVELS:
            errors.append(f"{label}: Frontmatter citation '{cid}' must be verified")

    inline_matches = INLINE_CERT_URL_RE.findall(body)
    if len(inline_matches) < 3:
        errors.append(f"{label}: Article body must include at least 3 inline /citations/cert-.../ source links")
    for slug_hit in inline_matches:
        cid = slug_hit.upper()
        rec = record_map.get(cid)
        if rec is None:
            errors.append(f"{label}: Inline link '/citations/{slug_hit}/' does not exist in {ledger_slug}.json")
        elif rec.get("verification_level") not in VERIFIED_LEVELS:
            errors.append(f"{label}: Inline-linked citation '{cid}' must be verified")

    claim_refs = fm.get("claimRefs") or []
    if not isinstance(claim_refs, list) or not claim_refs:
        errors.append(f"{label}: Frontmatter 'claimRefs' must list at least 1 active CLM-* proposition")
    elif global_claim_status_by_id is not None:
        for clm_id in claim_refs:
            meta = global_claim_status_by_id.get(str(clm_id))
            if meta is None:
                errors.append(f"{label}: claimRefs entry '{clm_id}' is absent from public/claims/*.json")
            else:
                clm_case_slug = meta[1] if len(meta) >= 3 else Path(meta[0]).stem
                clm_lifecycle = meta[-1]
                if clm_case_slug != case_slug:
                    errors.append(f"{label}: claimRefs entry '{clm_id}' belongs to '{clm_case_slug}', not '{case_slug}'")
                elif clm_lifecycle != "active":
                    errors.append(f"{label}: claimRefs entry '{clm_id}' is not active (lifecycle_status={clm_lifecycle!r})")

    return errors


def validate_repository(root_dir: Path = ROOT) -> tuple[list[str], dict[str, int]]:
    root_dir = root_dir.resolve()
    cases_dir = root_dir / "src" / "content" / "cases"
    articles_dir = root_dir / "src" / "content" / "articles"
    ledgers_dir = root_dir / "public" / "ledgers"
    claims_dir = root_dir / "public" / "claims"
    public_dir = root_dir / "public"

    all_errors: list[str] = []
    all_errors.extend(check_workspace_leaks(root_dir))

    ledger_map: dict[str, set[str]] = {}
    ledger_records_by_slug: dict[str, dict[str, dict[str, Any]]] = {}
    all_cert_ids: set[str] = set()
    reprint_edges: dict[str, str] = {}
    pending_reprint_targets: list[tuple[str, str, str]] = []
    ledger_files = sorted(ledgers_dir.glob("*.json")) if ledgers_dir.exists() else []
    if not ledger_files:
        all_errors.append("No JSON ledgers found in public/ledgers/")

    r2_manifest, manifest_errs = load_r2_scan_manifest(public_dir)
    all_errors.extend(manifest_errs)

    total_hosted = 0
    for lf in ledger_files:
        rec_map: dict[str, dict[str, Any]] = {}
        ids, h_cnt, errs = validate_ledger(
            lf,
            public_dir,
            r2_manifest=r2_manifest,
            reprint_edges_out=reprint_edges,
            pending_reprint_targets_out=pending_reprint_targets,
            records_out=rec_map,
        )
        ledger_map[lf.stem] = ids
        ledger_records_by_slug[lf.stem] = rec_map
        all_cert_ids.update(ids)
        total_hosted += h_cnt
        all_errors.extend(errs)

    for lf_name, cid, target_id in pending_reprint_targets:
        if target_id not in all_cert_ids:
            all_errors.append(f"{lf_name} [{cid}]: reprint_of target '{target_id}' does not exist in public/ledgers/*.json")
    for cyc in detect_reprint_cycles(reprint_edges):
        all_errors.append(f"Citation reprint_of cycle detected: {' -> '.join(cyc)}")

    claim_files = sorted(claims_dir.glob("*.json")) if claims_dir.exists() else []
    global_claim_status_by_id: dict[str, tuple[str, ...]] | None = {} if claim_files else None
    for clm_f in claim_files:
        try:
            cd = json.loads(clm_f.read_text(encoding="utf-8"))
            c_slug = str(cd.get("case_slug") or clm_f.stem)
            for clm in cd.get("claims") or []:
                if isinstance(clm, dict) and isinstance(clm.get("id"), str) and global_claim_status_by_id is not None:
                    global_claim_status_by_id[clm["id"]] = (clm_f.name, c_slug, str(clm.get("lifecycle_status") or ""))
        except Exception:
            pass

    open_targets_by_id: dict[str, dict[str, Any]] | None = None
    open_q_path = public_dir / "data" / "open-questions.json"
    if open_q_path.exists():
        try:
            oq_data = json.loads(open_q_path.read_text(encoding="utf-8"))
            if isinstance(oq_data.get("targets"), list):
                open_targets_by_id = {
                    str(t.get("target_id") or t.get("id") or ""): t
                    for t in oq_data["targets"]
                    if isinstance(t, dict)
                }
        except Exception as exc:
            all_errors.append(f"open-questions.json: Invalid JSON: {exc}")

    case_files = sorted(cases_dir.glob("*.md")) if cases_dir.exists() else []
    if not case_files:
        all_errors.append("No Case File Markdown files found in src/content/cases/")
    seen_target_ids: dict[str, str] = {}
    case_ledger_by_slug: dict[str, str] = {}
    for cf in case_files:
        c_errs = validate_case_file(cf, ledger_map, open_targets_by_id, global_claim_status_by_id)
        all_errors.extend(c_errs)
        raw_cf = cf.read_text(encoding="utf-8")
        if raw_cf.startswith("---"):
            pts = raw_cf.split("---", 2)
            if len(pts) >= 3:
                try:
                    fm_cf = (yaml.safe_load(pts[1]) or {}) if yaml is not None else extract_frontmatter_fallback(pts[1])
                except Exception:
                    fm_cf = {}
                l_slug = str(fm_cf.get("ledgerSlug") or "") if isinstance(fm_cf, dict) else ""
                if l_slug in ledger_map:
                    case_ledger_by_slug[cf.stem] = l_slug
                tid_cf = str(fm_cf.get("targetId") or "") if isinstance(fm_cf, dict) else ""
                if tid_cf:
                    prev_cf = seen_target_ids.get(tid_cf)
                    if prev_cf and prev_cf != cf.stem:
                        all_errors.append(f"{cf.name}: Duplicate targetId '{tid_cf}' already claimed by {prev_cf}.md")
                    else:
                        seen_target_ids[tid_cf] = cf.stem

    article_files = sorted(articles_dir.glob("*.md")) if articles_dir.exists() else []
    for af in article_files:
        all_errors.extend(
            validate_article_file(af, case_ledger_by_slug, ledger_records_by_slug, global_claim_status_by_id)
        )

    allow_empty_claims = len(case_files) < 18 and len(claim_files) == 0
    claim_res = validate_claims.validate_claims(
        root_dir=root_dir,
        allow_empty=allow_empty_claims,
        require_all_cases=(len(case_files) >= 18),
    )
    if not claim_res["ok"]:
        for ce in claim_res["errors"]:
            all_errors.append(f"[claims] {ce}")

    slips_dir = public_dir / "slips" / "packs"
    node_bin = shutil.which("node")
    if slips_dir.exists() and any(slips_dir.glob("*.json")) and node_bin:
        sproc = subprocess.run(
            [node_bin, str(SCRIPTS_DIR / "validate-slips.mjs"), "--root", str(root_dir)],
            capture_output=True,
            text=True,
        )
        if sproc.returncode != 0:
            for line in (sproc.stderr or sproc.stdout).splitlines():
                if line.strip():
                    all_errors.append(f"[slips] {line.strip()}")

    claim_stats = claim_res.get("stats", {})
    stats = {
        "cases": len(case_files),
        "articles": len(article_files),
        "citations": sum(len(v) for v in ledger_map.values()),
        "claims": int(claim_stats.get("totalClaims", 0)),
        "claim_ledgers": int(claim_stats.get("claimLedgers", 0)),
        "hosted_scans": total_hosted,
    }
    return all_errors, stats


def main(argv: Sequence[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Validate DRAgNEt case files, ledgers, claim graphs, and public hygiene.")
    ap.add_argument("--root", default=str(ROOT), help="Repository or staged bundle root directory")
    args = ap.parse_args(argv)

    all_errors, stats = validate_repository(Path(args.root))
    if all_errors:
        print(f"VALIDATION FAILED with {len(all_errors)} error(s):", file=sys.stderr)
        for e in all_errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    print(
        f"STRUCTURAL_AND_SCHEMA_CHECKS_PASSED ({stats['cases']} case files [{stats['articles']} articles], {stats['citations']} ledger citations, "
        f"{stats['claims']} claims across {stats['claim_ledgers']} claim ledgers, "
        f"{stats['hosted_scans']} pre-1931 scans verified; diplomatic transcription accuracy still requires human philological inspection)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
