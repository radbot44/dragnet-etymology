#!/usr/bin/env python3
"""DRAgNEt Offline Phonetics, Archive Packager, Read-Only Queue Client & Batch Sync CLI.

Supports both seeded Open Questions board targets and unseeded off-board headwords
end-to-end through Google Drive dragnet_outbox without requiring open-questions.json seeding.

Subcommands:
  - phonetics: Local phonetic, OCR-variant, and consonant-skeleton scorer.
  - fetch-next-target: Read-only GET helper for /api/v1/queue/next (falls back to /api/v1/status).
  - fetch-audit-brief: Read-only GET helper for /api/v1/runs/awaiting-audit or /api/v1/runs/<id>/brief.
  - pack-shard: Validates Schema v3.0 citations + pre-1931 WebPs and writes a shard .zip.
  - pack-outbox-claim: Writes a compact .outbox.json claim/lock ticket for Google Drive.
  - pack-outbox-pass1 / pack-outbox-pass2: Offline cross-shard & Markdown validator that builds a
    self-contained .dragnet.zip archive inside ./scratch for Drive outbox ingestion.
    Use the full checkout with Node 22 and npm ci for the shared source and article validators.
    scripts/poll_drive_outbox.py handles ingestion separately.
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
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from source_checks import printed_date_verified, validate_sources
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

try:
    import yaml  # type: ignore
except ImportError:
    yaml = None

GOOGLE_AGENT_UA = (
    "Mozilla/5.0 (compatible; Google-Agent; "
    "+https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
)
DEFAULT_HOST = "dragnet.tch.one"
DEFAULT_API_BASE = f"https://{DEFAULT_HOST}/api/v1"
DEFAULT_MCP_URL = f"https://{DEFAULT_HOST}/mcp"
OUTBOX_FOLDER_ID = os.environ.get("DRAGNET_OUTBOX_FOLDER_ID", "dragnet_outbox")
MAX_WEBP_BYTES = 5 * 1024 * 1024

OCR_SUBS: Tuple[Tuple[str, str], ...] = (
    ("m", "rn"), ("m", "nn"), ("rn", "m"), ("h", "li"), ("h", "b"),
    ("d", "cl"), ("cl", "d"), ("w", "vv"), ("e", "c"), ("c", "e"),
    ("i", "l"), ("l", "i"), ("t", "l"), ("u", "n"), ("n", "u"),
    ("s", "f"), ("ss", "fs"), ("g", "q"), ("o", "a"),
)

PHONETIC_SUBS: Tuple[Tuple[str, str], ...] = (
    ("ph", "f"), ("f", "ph"), ("sh", "sch"), ("sh", "s"), ("ck", "k"),
    ("c", "k"), ("dg", "g"), ("j", "g"), ("g", "j"), ("oo", "ou"),
    ("oo", "u"), ("ee", "ea"), ("ey", "y"), ("ey", "ie"), ("y", "ie"),
    ("y", "ey"), ("ie", "y"), ("in", "ing"), ("ing", "in"), ("wh", "w"),
    ("z", "s"), ("s", "z"), ("ll", "l"), ("l", "ll"), ("dd", "d"),
    ("mm", "m"), ("nn", "n"), ("gg", "g"), ("bb", "b"), ("pp", "p"),
    ("tt", "t"),
)

ARTICULATORY_CLASS: Dict[str, str] = {
    "p": "P", "b": "P", "f": "P", "v": "P",
    "t": "T", "d": "T",
    "s": "S", "z": "S", "c": "S", "j": "S",
    "k": "K", "g": "K", "q": "K", "x": "K", "h": "K",
    "m": "N", "n": "N",
    "l": "L", "r": "L",
    "w": "W", "y": "W",
}


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _apply_subs(word: str, rules: Sequence[Tuple[str, str]]) -> Set[str]:
    out: Set[str] = set()
    lower = word.lower()
    for src, dst in rules:
        start = 0
        while True:
            idx = lower.find(src, start)
            if idx == -1:
                break
            cand = lower[:idx] + dst + lower[idx + len(src):]
            if len(cand) >= 3:
                out.add(cand)
            start = idx + 1
    return out


def generate_ocr_variants(word: str, cap: int = 50) -> List[str]:
    base = word.lower().strip()
    return sorted({base} | _apply_subs(base, OCR_SUBS))[:cap]


def generate_phonetic_variants(word: str, cap: int = 50) -> List[str]:
    base = word.lower().strip()
    variants: Set[str] = {base} | _apply_subs(base, PHONETIC_SUBS)
    for i in range(1, len(base) - 1):
        if base[i] in "aeiou":
            for v in "aeiou":
                if v != base[i]:
                    variants.add(base[:i] + v + base[i + 1:])
    if base.endswith("s") and len(base) > 4:
        variants.add(base[:-1])
    else:
        variants.add(base + "s")
    if base.endswith("e") and len(base) > 4:
        variants.add(base[:-1] + "ing")
        variants.add(base + "d")
    return sorted(variants)[:cap]


def compile_dirty_ocr_regex_pattern(word: str) -> str:
    char_classes = {
        "a": "[aou]", "b": "[bh]", "c": "[ce]", "d": "(?:d|cl)", "e": "[eco]",
        "f": "[fsſ]", "g": "[gq]", "h": "(?:h|li|b)", "i": "[il1!]", "l": "[li1t]",
        "m": "(?:m|rn|nn)", "n": "[nu]", "o": "[oa0]", "r": "[r]", "s": "[sfſz]",
        "t": "[tl]", "u": "[un]", "w": "(?:w|vv)", "y": "[yv]", "z": "[zs]",
    }
    clean = word.lower().strip()
    joiner = r"(?:-\s*\n\s*|\s*-?\s*)?"
    stem = clean
    terminal = ""
    if len(clean) >= 4 and (clean.endswith("ey") or clean.endswith("ie")):
        stem = clean[:-2]
        terminal = "(?:[eco]?[yv]|[il1!][eco]s?)"
    elif len(clean) >= 3 and clean.endswith("y") and not re.search(r"[aeiou]y$", clean):
        stem = clean[:-1]
        terminal = "(?:[eco]?[yv]|[il1!][eco]s?)"

    pieces: List[str] = []
    i = 0
    while i < len(stem):
        ch = stem[i]
        if ch == " ":
            pieces.append(r"\s+")
        elif ch == "-":
            pieces.append(r"[-\s]*")
        elif ch in ("o", "e") and i + 1 < len(stem) and stem[i + 1] == ch:
            cls = char_classes[ch]
            pieces.append(f"{cls}(?:{joiner}{cls})?")
            i += 1
        else:
            pieces.append(char_classes.get(ch, re.escape(ch)))
        i += 1
    if terminal:
        pieces.append(terminal)
    return r"\b" + joiner.join(pieces) + r"(?:e?s)?\b"


def compile_orthographic_variant_regex(word: str) -> str:
    clean = word.lower().strip()
    all_forms: Set[str] = {
        clean,
        *generate_phonetic_variants(clean, 60),
        *generate_ocr_variants(clean, 30),
    }
    y_stem: Optional[str] = None
    if clean.endswith(("ey", "ie")):
        y_stem = clean[:-2]
    elif clean.endswith("y"):
        y_stem = clean[:-1]
    if y_stem and len(y_stem) >= 2:
        stems = {y_stem}
        if "oo" in y_stem:
            stems.add(y_stem.replace("oo", "o"))
        if "ee" in y_stem:
            stems.add(y_stem.replace("ee", "e"))
        for st in stems:
            if len(st) >= 2:
                for suf in ("y", "ie", "ey", "ies", "eys", "ys"):
                    all_forms.add(f"{st}{suf}")
    escaped = [
        re.sub(r"\s+", r"\\s+", re.escape(v))
        for v in sorted((f for f in all_forms if f), key=lambda x: (-len(x), x))
    ]
    return r"\b(?:" + "|".join(escaped) + r")\b"


def consonant_skeleton(form: str) -> str:
    s = form.lower().strip()
    for dg, repl in (
        ("tch", "s"), ("sch", "s"), ("sh", "s"), ("ch", "s"),
        ("ph", "f"), ("th", "t"), ("gh", "k"), ("ck", "k"),
        ("ng", "n"), ("qu", "k"), ("wh", "w"),
    ):
        s = s.replace(dg, repl)
    classes: List[str] = []
    for ch in s:
        cls = ARTICULATORY_CLASS.get(ch)
        if cls and (not classes or classes[-1] != cls):
            classes.append(cls)
    return "".join(classes)


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + (0 if ca == cb else 1)))
        prev = curr
    return prev[-1]


def score_phonological_contact(
    english_headword: str,
    donor_form: str,
    donor_attested_year: Optional[int] = None,
    english_baseline_year: Optional[int] = None,
) -> Dict[str, Any]:
    skel_en = consonant_skeleton(english_headword)
    skel_do = consonant_skeleton(donor_form)
    dist = _levenshtein(skel_en, skel_do)
    max_len = max(len(skel_en), len(skel_do), 1)
    pct = round((1.0 - dist / max_len) * 100)
    chronology_ok = (
        donor_attested_year <= english_baseline_year
        if (donor_attested_year is not None and english_baseline_year is not None)
        else True
    )
    if dist == 0:
        tier = "exact_consonant_skeleton_match"
    elif pct >= 75:
        tier = "strong_articulatory_alignment"
    elif pct >= 60:
        tier = "moderate_articulatory_alignment"
    else:
        tier = "weak_or_divergent_skeleton"
    return {
        "english_headword": english_headword,
        "donor_form": donor_form,
        "english_skeleton": skel_en,
        "donor_skeleton": skel_do,
        "skeleton_edit_distance": dist,
        "skeleton_match_percent": pct,
        "qualitative_tier": tier,
        "chronology_plausible": chronology_ok,
        "candidate_viable": chronology_ok and pct >= 60,
    }


def score_phonetics_and_variants_local(
    english_headword: str,
    donors: Optional[Sequence[str]] = None,
    donor_year: Optional[int] = None,
    baseline_year: Optional[int] = None,
) -> Dict[str, Any]:
    return {
        "english_headword": english_headword,
        "consonant_skeleton": consonant_skeleton(english_headword),
        "dirty_ocr_regex": compile_dirty_ocr_regex_pattern(english_headword),
        "phonetic_orthographic_regex": compile_orthographic_variant_regex(english_headword),
        "ocr_variants": generate_ocr_variants(english_headword, 50),
        "phonetic_variants": generate_phonetic_variants(english_headword, 50),
        "donor_comparisons": [
            score_phonological_contact(english_headword, d, donor_year, baseline_year)
            for d in (donors or [])
        ],
    }


def http_get_json(url: str, timeout: int = 30) -> Dict[str, Any]:
    req = urllib.request.Request(
        url,
        method="GET",
        headers={"Accept": "application/json", "User-Agent": GOOGLE_AGENT_UA},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_next_target_readonly(
    api_base: str,
    target_override: Optional[str] = None,
    baseline_year: Optional[int] = None,
    category: Optional[str] = None,
) -> Dict[str, Any]:
    base = api_base.rstrip("/")
    if target_override:
        enc = urllib.parse.quote(target_override.strip(), safe="")
        try:
            brief = http_get_json(f"{base}/targets/{enc}")
            status = http_get_json(f"{base}/status?limit=20")
            blk = int(status.get("next_open_block") or 6300)
            tgt = brief.get("target") or {}
            slug = str(tgt.get("slug") or target_override.lower())
            return {
                "source": "public_target_get",
                "next_open_block": blk,
                "provisional_run_id": f"RUN-{blk}-{slug}",
                "certificate_id_prefix": f"CERT-{blk}-",
                "queued_target": tgt,
                "brief": brief,
            }
        except urllib.error.HTTPError as e:
            if e.code not in (400, 401, 404):
                raise

    if not target_override:
        try:
            res = http_get_json(f"{base}/queue/next")
            res["source"] = "public_queue_next"
            return res
        except urllib.error.HTTPError as e:
            if e.code not in (400, 401, 404):
                raise

    status = http_get_json(f"{base}/status?limit=50")
    blk = int(status.get("next_open_block") or 6300)
    queue = status.get("up_next_queue") or []
    chosen = None
    if target_override:
        key = target_override.strip().lower()
        for item in queue:
            if str(item.get("target_id", "")).lower() == key or str(item.get("slug", "")).lower() == key:
                chosen = item
                break
        if not chosen:
            raw_hw = target_override.strip()
            norm_slug = re.sub(r"[^a-z0-9]+", "-", raw_hw.lower()).strip("-")
            chosen = {
                "target_id": "AUTO",
                "headword": raw_hw,
                "slug": norm_slug,
                "category": category or "vernacular_slang",
                "etymology_status": "origin_unknown",
                "baseline_year": int(baseline_year) if baseline_year else 1900,
                "priority_band": "OFF_BOARD",
                "off_board": True,
            }
    elif queue:
        chosen = queue[0]

    if not chosen:
        raise RuntimeError("No matching QUEUED target found via public GET /api/v1/status.")

    hw = str(chosen["headword"])
    byr = int(chosen.get("baseline_year") or 1900)
    cutoff = max(1650, byr - 1)
    phon = score_phonetics_and_variants_local(hw, baseline_year=byr)
    slug = str(chosen["slug"])
    return {
        "source": "status_fallback_local_phonetics",
        "next_open_block": blk,
        "provisional_run_id": f"RUN-{blk}-{slug}",
        "certificate_id_prefix": f"CERT-{blk}-",
        "queued_target": chosen,
        "brief": {
            "blind_audit": False,
            "target": chosen,
            "baseline_windows": {
                "earliest_baseline_year": byr,
                "latest_sense_baseline_year": byr,
                "sense_milestone_years": [byr],
                "pre_baseline_cutoff_year": cutoff,
            },
            "phonetics_and_ocr": {
                **phon,
                "chronicling_america_pre_cutoff_url": (
                    f"https://www.loc.gov/collections/chronicling-america/?ops=~&qs={urllib.parse.quote(hw)}"
                    f"&dates=1770/{cutoff}&fo=json&c=25"
                ),
                "internet_archive_pre_cutoff_query": f'("{hw}") AND mediatype:(texts) AND date:[1650-01-01 TO {cutoff}-12-31]',
            },
            "prior_art_gate": {
                "mandatory_step_0_checklist": [
                    "Audit OED Online, Green's Dictionary of Slang, HDAS, DARE, and Etymonline sense-by-sense.",
                    "Search ADS-L, Wordorigins.org, Language Log, World Wide Words, Barry Popik, and Gerald Cohen.",
                ]
            },
            "existing_citations": [],
        },
    }


def fetch_audit_brief_readonly(
    api_base: str,
    run_id_or_slug: Optional[str] = None,
    blind: bool = True,
) -> Dict[str, Any]:
    base = api_base.rstrip("/")
    bflag = "1" if blind else "0"
    if run_id_or_slug:
        enc = urllib.parse.quote(run_id_or_slug.strip(), safe="")
        return http_get_json(f"{base}/runs/{enc}/brief?blind={bflag}")
    return http_get_json(f"{base}/runs/awaiting-audit?blind={bflag}")


# ============================================================================
# 3. Schema v3.0 Citation, WebP & Case Markdown Validators (Offline)
# ============================================================================

VALID_RECORD_TYPES = {"attestation", "contextual_evidence", "hypothesis", "rejected_lead"}
VALID_VER_LEVELS = {"discovered", "agent_verified", "human_verified", "externally_recognized"}
VERIFIED_CITATION_LEVELS = {"agent_verified", "human_verified", "externally_recognized"}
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
CERT_ID_EXACT_RE = re.compile(r"^CERT-\d{3,6}-\d{3}[A-Za-z]?$")
CERT_ID_FIND_RE = re.compile(r"\bCERT-\d{3,6}-\d{3}[A-Za-z]?\b")
FLOAT_4DEC_RE = re.compile(r"\b0\.\d{4}\b")
DECIMAL_YEAR_RE = re.compile(r"\b\d+\.\d+\s*(?:years?|yrs?)\b", re.IGNORECASE)
FORBIDDEN_TEXT_RE = re.compile(
    "|".join(
        [
            r"drive[.]google[.]com",
            r"docs[.]google[.]com",
            r"googledrive[:][/][/]",
            r"zenodo",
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


def find_disallowed_workspace_token(text: Any, check_raw_drive_ids: bool = True) -> Optional[str]:
    s = "" if text is None else str(text)
    m = FORBIDDEN_TEXT_RE.search(s)
    if m:
        return m.group(0)
    if check_raw_drive_ids:
        for gm in RAW_DRIVE_ID_TOKEN_RE.finditer(s):
            tok = gm.group(0)
            if re.search(r"[A-Z]", tok) and re.search(r"[a-z]", tok) and re.search(r"\d", tok):
                return tok
    return None


def is_webp_bytes(data: bytes) -> bool:
    return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def extract_citations_list(raw: Any) -> List[Dict[str, Any]]:
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict):
        for key in ("citations", "records", "certificates"):
            if isinstance(raw.get(key), list):
                return raw[key]
    raise ValueError("Citations JSON must be a list or an object containing a 'citations' list.")



ALIAS_DROP_KEYS = {
    "publication_date", "display_date", "date", "page_or_column", "page_column",
    "pagination", "sense_gloss", "year", "proposer_agent", "author", "title",
    "publication", "publisher", "archive",
}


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
    lead_parts = [_paren_to_bracket(pt) for pt in (author, title) if pt]
    lead = ", ".join(lead_parts)
    if lead and pub:
        return f"{lead} ({pub.strip('[]')})"
    return lead or pub or ""


def normalize_citation_for_astro(raw: Dict[str, Any], role: str) -> Dict[str, Any]:
    c = {k: v for k, v in raw.items() if k not in ALIAS_DROP_KEYS}
    cid = str(raw.get("id") or "")
    c["id"] = cid
    c["slug"] = str(raw.get("slug") or cid.lower())
    c["case_slug"] = str(raw.get("case_slug") or "")
    c["headword"] = str(raw.get("headword") or c["case_slug"])
    c["attested_form"] = str(raw.get("attested_form") or c["headword"])
    c["record_type"] = raw.get("record_type")
    c["record_subtype"] = raw.get("record_subtype", None)
    c["verification_level"] = "discovered" if role == "proposer" else raw.get("verification_level", "discovered")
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
    if isinstance(raw.get("scan"), dict):
        sc_in = raw["scan"]
        scan_out: Dict[str, Any] = {
            "hosted_path": sc_in.get("hosted_path"),
            "rights_status": str(sc_in.get("rights_status") or (
                "us_public_domain_pre_1931" if isinstance(c["publication_year"], int) and c["publication_year"] <= 1930 else "post_1930_external_link_only"
            )),
            "rights_note": str(sc_in.get("rights_note") or (
                f"Published {c['publication_year']}; US public domain."
                if isinstance(c["publication_year"], int) and c["publication_year"] <= 1930
                else "Post-1930 external reference; linked externally only."
            )),
        }
        if "rights_cleared" in sc_in:
            scan_out["rights_cleared"] = sc_in["rights_cleared"]
        c["scan"] = scan_out
    return c


def validate_v3_citations_and_scans(
    citations: List[Dict[str, Any]],
    scans_by_cert_id: Dict[str, Path],
    require_all_pre1931_scans: bool = True,
    role: str = "proposer",
) -> List[str]:
    errors: List[str] = []
    seen_ids: Set[str] = set()
    seen_urls: Set[str] = set()

    for idx, c in enumerate(citations):
        cid = str(c.get("id") or f"index_{idx}")
        if not CERT_ID_EXACT_RE.match(cid):
            errors.append(f"{cid}: invalid citation id (expected CERT-XXXX-YYY)")
        if cid in seen_ids:
            errors.append(f"{cid}: duplicate citation id")
        seen_ids.add(cid)

        case_slug = str(c.get("case_slug") or "").strip()
        if not case_slug:
            errors.append(f"{cid}: missing case_slug")
        if not str(c.get("headword") or "").strip():
            errors.append(f"{cid}: missing headword")
        if not str(c.get("attested_form") or "").strip():
            errors.append(f"{cid}: missing attested_form")
        if not str(c.get("sort_date") or "").strip():
            errors.append(f"{cid}: missing sort_date (YYYY-MM-DD)")
        for req_f in ("date_display", "short_gloss", "source_publication", "source_archive"):
            if not isinstance(c.get(req_f), str) or not c[req_f].strip():
                errors.append(f"{cid}: missing Astro CitationRecord string '{req_f}'")
        for str_f in ("page_and_column", "linguistic_note", "analysis_notes"):
            if not isinstance(c.get(str_f), str):
                errors.append(f"{cid}: '{str_f}' must be a string")

        rtype = str(c.get("record_type") or "")
        if rtype not in VALID_RECORD_TYPES:
            errors.append(f"{cid}: invalid record_type '{rtype}'")

        vlevel = "discovered" if role == "proposer" else str(c.get("verification_level") or "discovered")
        if vlevel not in VALID_VER_LEVELS:
            errors.append(f"{cid}: invalid verification_level '{vlevel}'")
        if rtype == "attestation" and vlevel != "discovered" and c.get("masthead_date_verified") is not True:
            errors.append(f"{cid}: promoted attestation requires masthead_date_verified=true")

        pub_year = c.get("publication_year", c.get("year"))
        if not isinstance(pub_year, int):
            errors.append(f"{cid}: publication_year/year must be an integer, got {pub_year!r}")
            continue

        url = str(c.get("source_url") or "").strip()
        if not url.startswith("https://"):
            errors.append(f"{cid}: source_url must start with https://")
        elif url in seen_urls:
            errors.append(f"{cid}: duplicate source_url '{url}'")
        seen_urls.add(url)

        quote = str(c.get("verbatim_quote") or "").strip()
        if len(quote) < 40:
            errors.append(f"{cid}: verbatim_quote must be >= 40 chars (got {len(quote)})")

        serialized = json.dumps(c, ensure_ascii=False)
        if find_disallowed_workspace_token(serialized, check_raw_drive_ids=True):
            errors.append(f"{cid}: contains disallowed Google Drive, sandbox, or Zenodo reference")
        if FLOAT_4DEC_RE.search(serialized):
            errors.append(f"{cid}: contains raw 4-decimal float score (use natural prose instead)")

        scan_obj = c.get("scan")
        if not isinstance(scan_obj, dict):
            errors.append(
                f"{cid}: 'scan' MUST be a dict (use hosted_path: null for post-1930 items, never scan: null)"
            )
        else:
            hp = scan_obj.get("hosted_path")
            if pub_year > 1930 and hp is not None and scan_obj.get("rights_cleared") is not True:
                errors.append(f"{cid}: post-1930 source ({pub_year}) must set scan.hosted_path = null")
            if hp is not None:
                expected_hp = f"/scans/{case_slug}/{cid}.webp"
                hashed = re.fullmatch(re.escape(expected_hp[:-5]) + r"\.[a-f0-9]{64}\.webp", str(hp))
                if hp != expected_hp and not hashed:
                    errors.append(f"{cid}: expected scan.hosted_path '{expected_hp}', got {hp!r}")
            if pub_year <= 1930 and require_all_pre1931_scans and hp is not None and cid not in scans_by_cert_id:
                errors.append(f"{cid}: missing pre-1931 WebP file {cid}.webp")

        if cid in scans_by_cert_id:
            p = scans_by_cert_id[cid]
            raw_bytes = p.read_bytes()
            if not is_webp_bytes(raw_bytes):
                errors.append(f"{cid}: {p.name} is not a valid RIFF..WEBP image")
            if len(raw_bytes) > MAX_WEBP_BYTES:
                errors.append(f"{cid}: WebP {p.name} exceeds 5 MB ({len(raw_bytes)} bytes)")
            if pub_year > 1930 and not (isinstance(scan_obj, dict) and scan_obj.get("rights_cleared") is True):
                errors.append(f"{cid}: refusing to package scan for post-1930 work ({pub_year})")

    return errors


def validate_case_markdown_local(raw_md: str, expected_slug: str, known_cert_ids: Set[str]) -> List[str]:
    errors: List[str] = []
    if not raw_md.startswith("---"):
        return ["Case Markdown must start with YAML frontmatter (---)."]
    end_idx = raw_md.find("\n---", 3)
    if end_idx == -1:
        return ["Unclosed YAML frontmatter block in Case Markdown."]
    fm_text = raw_md[4:end_idx]

    if yaml is not None:
        try:
            fm = yaml.safe_load(fm_text) or {}
        except Exception as exc:
            return [f"Invalid YAML frontmatter in Case Markdown: {exc}"]
        if not isinstance(fm, dict):
            return ["Case Markdown YAML frontmatter must parse to an object."]

        if str(fm.get("ledgerSlug") or "").strip() != expected_slug:
            errors.append(f"Frontmatter ledgerSlug must equal '{expected_slug}'.")
        author_cit = str(fm.get("authorCitation") or "Callahan, Joshua")
        if "," not in author_cit:
            errors.append("Frontmatter authorCitation must use 'Last, First' format (e.g. 'Callahan, Joshua').")

        for key in REQUIRED_ASTRO_TOP_STRINGS:
            val = fm.get(key)
            if not isinstance(val, str) or not val.strip():
                errors.append(f"Missing or empty required Astro frontmatter string '{key}'.")
        pub_status = fm.get("publicationStatus")
        if pub_status not in VALID_PUBLICATION_STATUSES:
            errors.append(
                f"Astro frontmatter 'publicationStatus' must be one of {sorted(VALID_PUBLICATION_STATUSES)} (got {pub_status!r})."
            )
        pdate = fm.get("pubDate")
        if not isinstance(pdate, dt.date):
            try:
                dt.date.fromisoformat(str(pdate))
            except ValueError:
                errors.append("Invalid required Astro frontmatter date 'pubDate'.")

        eka = fm.get("earliestKnownAttestation")
        if not isinstance(eka, dict):
            errors.append("Missing required Astro frontmatter object 'earliestKnownAttestation'.")
        else:
            for subk in ("form", "dateDisplay", "source", "citedIn", "url"):
                if not isinstance(eka.get(subk), str) or not str(eka.get(subk)).strip():
                    errors.append(f"Astro frontmatter 'earliestKnownAttestation.{subk}' must be a non-empty string.")
            if isinstance(eka.get("url"), str) and not eka["url"].startswith(("https://", "http://")):
                errors.append("Astro frontmatter 'earliestKnownAttestation.url' must be an http(s) URL.")
            if not isinstance(eka.get("year"), (int, float)) or isinstance(eka.get("year"), bool):
                errors.append("Astro frontmatter 'earliestKnownAttestation.year' must be a number.")

        end = fm.get("earliestNewDiscovery")
        if not isinstance(end, dict):
            errors.append("Missing required Astro frontmatter object 'earliestNewDiscovery'.")
        else:
            for subk in ("form", "dateDisplay", "source", "location", "antedatingSummary", "archiveUrl", "certId"):
                if not isinstance(end.get(subk), str) or not str(end.get(subk)).strip():
                    errors.append(f"Astro frontmatter 'earliestNewDiscovery.{subk}' must be a non-empty string.")
            if isinstance(end.get("archiveUrl"), str) and not end["archiveUrl"].startswith(("https://", "http://")):
                errors.append("Astro frontmatter 'earliestNewDiscovery.archiveUrl' must be an http(s) URL.")
            if not isinstance(end.get("year"), (int, float)) or isinstance(end.get("year"), bool):
                errors.append("Astro frontmatter 'earliestNewDiscovery.year' must be a number.")

        ef = fm.get("establishedFacts")
        if not isinstance(ef, list) or not all(isinstance(x, str) and x.strip() for x in ef):
            errors.append("Missing or invalid required Astro frontmatter string list 'establishedFacts'.")

        oh = fm.get("originHypothesis")
        if not isinstance(oh, dict):
            errors.append("Missing required Astro frontmatter object 'originHypothesis'.")
        else:
            for subk in ("label", "summary", "boundaryNote"):
                if not isinstance(oh.get(subk), str) or not str(oh.get(subk)).strip():
                    errors.append(f"Astro frontmatter 'originHypothesis.{subk}' must be a non-empty string.")

        ct = fm.get("chronologyTimeline")
        if not isinstance(ct, list):
            errors.append("Missing required Astro frontmatter list 'chronologyTimeline'.")
        else:
            for idx, row in enumerate(ct):
                if not isinstance(row, dict):
                    errors.append(f"Astro frontmatter 'chronologyTimeline[{idx}]' must be an object.")
                    continue
                for subk in ("date", "form", "source", "note", "certId"):
                    if not isinstance(row.get(subk), str) or not str(row.get(subk)).strip():
                        errors.append(f"Astro frontmatter 'chronologyTimeline[{idx}].{subk}' must be a non-empty string.")

        for id_list_key in ("featuredScanIds", "rejectedLeadIds"):
            id_list = fm.get(id_list_key)
            if not isinstance(id_list, list) or not all(isinstance(x, str) and x.strip() for x in id_list):
                errors.append(f"Missing or invalid required Astro frontmatter string list '{id_list_key}'.")
            else:
                for cid in id_list:
                    if cid.strip() not in known_cert_ids:
                        errors.append(f"Astro frontmatter '{id_list_key}' references '{cid}' which is absent from citations.")

        rk = fm.get("reuseKit")
        if not isinstance(rk, dict):
            errors.append("Missing required Astro frontmatter object 'reuseKit'.")
        else:
            for subk in REQUIRED_REUSE_KIT_KEYS:
                if not isinstance(rk.get(subk), str) or not str(rk.get(subk)).strip():
                    errors.append(f"Astro frontmatter 'reuseKit.{subk}' must be a non-empty string.")
    else:
        m_slug = re.search(r"^ledgerSlug:[ \t]*['\"]?([^'\"\n]+)['\"]?$", fm_text, re.MULTILINE)
        if not m_slug or m_slug.group(1).strip() != expected_slug:
            errors.append(f"Frontmatter ledgerSlug must equal '{expected_slug}'.")
        m_auth = re.search(r"^authorCitation:[ \t]*['\"]?([^'\"\n]+)['\"]?$", fm_text, re.MULTILINE)
        if m_auth and "," not in m_auth.group(1):
            errors.append("Frontmatter authorCitation must use 'Last, First' format (e.g. 'Callahan, Joshua').")
        for req_key in (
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
        ):
            if not re.search(rf"^{re.escape(req_key)}:(?:[ \t]|$)", fm_text, re.MULTILINE):
                errors.append(f"Missing required Astro frontmatter field '{req_key}'.")
        if re.search(r"^reuseKit:(?:[ \t]|$)", fm_text, re.MULTILINE):
            for subk in REQUIRED_REUSE_KIT_KEYS:
                if not re.search(
                    rf"^[ \t]+{re.escape(subk)}:(?:[ \t]*(?!['\"]{{2}}[ \t]*$)\S|[ \t]*\r?\n[ \t]{{3,}}\S)",
                    fm_text,
                    re.MULTILINE,
                ):
                    errors.append(f"Astro frontmatter 'reuseKit.{subk}' must be a non-empty string.")

    tok = find_disallowed_workspace_token(raw_md, check_raw_drive_ids=True)
    if tok:
        errors.append(f"Disallowed workspace/Drive/Zenodo token '{tok}' in Case Markdown.")
    if FLOAT_4DEC_RE.search(raw_md):
        errors.append("Case Markdown contains raw 4-decimal score; use qualitative phrasing.")
    dec = DECIMAL_YEAR_RE.search(raw_md)
    if dec:
        errors.append(f"Case Markdown uses decimal years ('{dec.group(0)}'); use natural years, months, and days.")
    for ref in sorted(set(CERT_ID_FIND_RE.findall(raw_md))):
        if ref not in known_cert_ids:
            errors.append(f"Case Markdown references '{ref}' which is absent from citations.")
    return errors


def validate_claims_verification_floor_local(
    claims_raw: str,
    citations: List[Dict[str, Any]],
) -> List[str]:
    """Fail offline if an active supported attestation/antedating claim rests solely on 'discovered' citations."""
    errors: List[str] = []
    try:
        cdata = json.loads(claims_raw)
    except Exception as exc:
        return [f"claims.json: invalid JSON ({exc})"]
    if not isinstance(cdata, dict) or not isinstance(cdata.get("claims"), list):
        return ["claims.json: expected an object containing a 'claims' list"]
    if not cdata["claims"] or any(not isinstance(claim, dict) for claim in cdata["claims"]):
        return ["claims.json: expected a nonempty list of claim objects"]
    vlevel_by_id = {str(c.get("id") or ""): str(c.get("verification_level") or "discovered") for c in citations}
    for clm in cdata["claims"]:
        if not isinstance(clm, dict) or clm.get("lifecycle_status") != "active":
            continue
        clm_id = str(clm.get("id") or "<missing-claim-id>")
        ev_list = clm.get("evidence") or []
        for ev in ev_list:
            if not isinstance(ev, dict):
                continue
            ref = str(ev.get("ref") or "")
            if ref.startswith("CERT-") and ref not in vlevel_by_id:
                errors.append(f"claims.json [{clm_id}]: evidence ref '{ref}' is absent from packaged citations")
        if clm.get("assessment") == "supported" and clm.get("type") in {"attestation", "antedating"}:
            supports = [
                str(ev.get("ref") or "")
                for ev in ev_list
                if isinstance(ev, dict)
                and ev.get("relationship") == "supports"
                and str(ev.get("ref") or "").startswith("CERT-")
            ]
            if not any(vlevel_by_id.get(ref) in VERIFIED_CITATION_LEVELS for ref in supports):
                errors.append(
                    f"claims.json [{clm_id}]: active supported {clm.get('type')} claim requires a verified supporting citation"
                )
            if clm.get("type") == "antedating":
                advancing = (clm.get("antedating_baseline") or {}).get("advancing_citation_ref")
                if advancing not in supports or vlevel_by_id.get(advancing) not in VERIFIED_CITATION_LEVELS:
                    errors.append(f"claims.json [{clm_id}]: advancing citation {advancing!r} must itself be verified and support this claim")
    return errors


def check_publication_history(claims_raw: str, slug: str, repo_dir: Optional[str]) -> List[Dict[str, Any]]:
    """Use the importer's append-only checks before creating any Pass 2 volumes."""
    from validate_claim_history import compare

    path = f"public/claims/{slug}.json"
    previous = []
    # The checkout can contain the staged candidate. Only committed reviews are historical.
    # Never implicitly trust a baseline from the packer's installation directory.
    if repo_dir and (Path(repo_dir) / ".git").exists():
        root = Path(repo_dir).resolve()
        def committed(*args):
            return subprocess.check_output(["git", *args], cwd=root)

        if committed("ls-tree", "--name-only", "HEAD", "--", path).strip():
            previous = json.loads(committed("show", "HEAD:" + path))["claims"]
    errors = compare(previous, json.loads(claims_raw)["claims"], path)
    if errors:
        raise ValueError("Invalid review history before packaging:\n - " + "\n - ".join(errors))
    return previous


def pack_shard_zip(
    citations_json_path: Path,
    scans_dir: Optional[Path],
    out_zip_path: Path,
    allow_missing_pre1931_scans: bool = False,
    role: str = "auto",
) -> Dict[str, Any]:
    raw = json.loads(citations_json_path.read_text(encoding="utf-8"))
    raw_list = extract_citations_list(raw)
    if role in {"proposer", "redteam"}:
        role_in = role
    elif allow_missing_pre1931_scans or any(
        isinstance(item, dict) and item.get("verification_level") in VERIFIED_CITATION_LEVELS
        for item in raw_list
    ):
        role_in = "redteam"
    else:
        role_in = "proposer"
    citations = [normalize_citation_for_astro(c, role_in) for c in raw_list]
    scans_map: Dict[str, Path] = {}
    if scans_dir and scans_dir.exists():
        for p in sorted(scans_dir.glob("*.webp")):
            scans_map[p.stem] = p

    errs = validate_v3_citations_and_scans(
        citations,
        scans_map,
        require_all_pre1931_scans=not allow_missing_pre1931_scans,
        role=role_in,
    )
    if errs:
        raise ValueError("Shard validation failed:\n - " + "\n - ".join(errs))

    validate_sources(citations=citations, required=role_in == "redteam")
    manifest_entries: Dict[str, Dict[str, Any]] = {}
    out_zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("citations.json", json.dumps(citations, indent=2, ensure_ascii=False))
        for cid, p in sorted(scans_map.items()):
            data = p.read_bytes()
            sha = hashlib.sha256(data).hexdigest()
            zf.writestr(f"scans/{cid}.webp", data)
            manifest_entries[cid] = {"bytes": len(data), "sha256": sha}
        zf.writestr("local_scan_manifest.json", json.dumps(manifest_entries, indent=2))

    return {
        "ok": True,
        "zip_path": str(out_zip_path),
        "zip_bytes": out_zip_path.stat().st_size,
        "citation_count": len(citations),
        "webp_count": len(scans_map),
    }


def load_shards_from_zips(zip_paths: Sequence[Path], work_dir: Path) -> Tuple[List[Dict[str, Any]], Dict[str, Path]]:
    work_dir.mkdir(parents=True, exist_ok=True)
    all_citations: List[Dict[str, Any]] = []
    scans_map: Dict[str, Path] = {}
    for i, zp in enumerate(zip_paths):
        sub = work_dir / f"shard_{i}"
        sub.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zp, "r") as zf:
            zf.extractall(sub)
        cpath = sub / "citations.json"
        if not cpath.exists():
            json_files = [p for p in sub.rglob("*.json") if "manifest" not in p.name and "outbox_job" not in p.name]
            if not json_files:
                raise FileNotFoundError(f"No citations.json found inside {zp}")
            cpath = json_files[0]
        raw = json.loads(cpath.read_text(encoding="utf-8"))
        all_citations.extend(extract_citations_list(raw))
        for wp in sub.rglob("*.webp"):
            scans_map[wp.stem] = wp
    return all_citations, scans_map


# ============================================================================
# 4. Offline Outbox Packagers (For Google Drive dragnet_outbox)
# ============================================================================

def pack_outbox_claim(args: argparse.Namespace) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "schema_version": "dragnet_outbox_v1",
        "job_type": args.action,
        "created_at": _now_iso(),
        "target_id": args.target_id.upper() if args.target_id else "AUTO",
        "case_slug": getattr(args, "case_slug", None),
        "headword": getattr(args, "headword", None),
        "baseline_year": getattr(args, "baseline_year", None),
        "category": getattr(args, "category", None),
        "run_id": args.run_id,
        "agent_name": args.agent_name,
    }
    if args.action == "open_pr":
        payload["draft"] = not bool(getattr(args, "ready_for_review", False))
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {"ok": True, "outbox_ticket": str(out_path), "outbox_drive_folder_id": OUTBOX_FOLDER_ID}


def validate_article_for_bundle(
    article: str,
    slug: str,
    claims: Dict[str, Any],
    citations: List[Dict[str, Any]],
    scan_manifest: Dict[str, Dict[str, Any]],
    repo_dir: Path,
) -> None:
    """Validate the final story before writing even the first scan volume."""
    validator = repo_dir / "scripts" / "validate-article.mjs"
    node = shutil.which("node")
    if not node or not validator.is_file():
        raise ValueError("article.md requires Node.js and a repository checkout with npm ci (see --repo-dir).")
    scans = set(scan_manifest)
    for entry in scan_manifest.values():
        scans.add(f"/scans/{slug}/{entry['cert_id']}.{entry['sha256']}.webp")
    data = repo_dir / "public" / "data"
    for path in (data / "r2-scan-manifest.json", data / "r2-scan-manifests" / f"{slug}.json"):
        if path.is_file():
            for key, entry in json.loads(path.read_text(encoding="utf-8")).items():
                if 0 < entry.get("bytes", 0) <= MAX_WEBP_BYTES and re.fullmatch(r"[a-f0-9]{64}", str(entry.get("sha256"))):
                    scans.add(key)
    proc = subprocess.run(
        [node, str(validator)],
        input=json.dumps(dict(article=article, slug=slug, citations=citations, claims=claims, scans=sorted(scans))),
        capture_output=True, encoding="utf-8",
    )
    if proc.returncode:
        raise ValueError(f"article.md failed offline validation:\n{proc.stderr.strip()}")


def check_frozen_bundle(payloads, citations, scan_manifest, slug, target_id, block, root, stage_root, previous):
    """Replay the importer's checks on the serialized submission, not a sibling working ledger."""
    claims = json.loads(payloads["claims.json"])["claims"]
    if not any(c.get("reviews") for c in claims):
        return
    from poll_drive_outbox import check_frozen_scans, reconcile_and_validate_claims, _load_repo_r2_manifest
    packaged = {row["cert_id"]: row for row in scan_manifest.values()}
    check_frozen_scans(citations, packaged)
    # Inherited proof must have been available in the review workspace.
    inherited = _load_repo_r2_manifest(root)
    preview = {}
    for row in citations:
        path = row["scan"]["hosted_path"]
        if not path:
            continue
        entry = packaged.get(row["id"]) or inherited.get(path)
        if not entry or entry.get("sha256") != path.rsplit(".", 2)[1] or not entry.get("bytes"):
            raise ValueError(f"{row['id']}: missing or inconsistent review scan manifest entry for {path}")
        preview[path] = entry
    reconcile_and_validate_claims(
        claims_raw=payloads["claims.json"], case_md_raw=payloads.get("case.md"),
        citations=citations, role="redteam", case_slug=slug, target_id=target_id,
        block_number=None, provisional_block=block, r2_entries=preview,
        repo_dir=root, stage_root=stage_root, extra_docs=payloads, previous_claims=previous)


def pack_outbox_stage_zip(args: argparse.Namespace, stage: str) -> Dict[str, Any]:
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.case_slug):
        raise ValueError("Invalid case_slug in outbox submission")
    work_dir = Path(args.scratch_dir)
    if work_dir.exists():
        shutil.rmtree(work_dir, ignore_errors=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    try:
        citations, scans_map = load_shards_from_zips([Path(p) for p in args.shard_zips], work_dir)
        citations.sort(key=lambda c: str(c.get("id", "")))

        role = "proposer" if stage == "pass1" else "redteam"
        citations = [normalize_citation_for_astro(c, role) for c in citations]
        errs = validate_v3_citations_and_scans(
            citations,
            scans_map,
            require_all_pre1931_scans=(stage == "pass1"),
            role=role,
        )
        if errs:
            raise ValueError("Outbox citation/scan validation failed:\n - " + "\n - ".join(errs))

        if any(c["case_slug"] != args.case_slug for c in citations):
            raise ValueError("Packaged citations must all belong to --case-slug.")
        validate_sources(citations=citations, required=stage == "pass2")
        known_ids = {str(c["id"]) for c in citations}
        if args.existing_cert_ids_file and Path(args.existing_cert_ids_file).exists():
            extra = json.loads(Path(args.existing_cert_ids_file).read_text(encoding="utf-8"))
            if isinstance(extra, list):
                known_ids.update(str(x) for x in extra)

        provisional_block: Optional[int] = args.provisional_block
        if provisional_block is None and citations:
            m_blk = re.match(r"^CERT-(\d{3,6})-", str(citations[0]["id"]))
            if m_blk:
                provisional_block = int(m_blk.group(1))

        case_md = Path(args.case_md_file).read_text(encoding="utf-8") if getattr(args, "case_md_file", None) else None
        next_status = args.next_status or ("AWAITING_AUDIT" if stage == "pass1" else "STAGE_B_PACK_READY")

        if stage == "pass2" and next_status == "STAGE_B_PACK_READY":
            if not case_md:
                raise ValueError("STAGE_B_PACK_READY requires --case-md-file.")
            md_errs = validate_case_markdown_local(case_md, args.case_slug, known_ids)
            if md_errs:
                raise ValueError("Case Markdown failed local DRAgNEt v3 / Astro schema lint:\n - " + "\n - ".join(md_errs))
            disc_att = [
                str(c["id"])
                for c in citations
                if c.get("record_type") == "attestation" and c.get("verification_level") == "discovered"
            ]
            if disc_att:
                raise ValueError(
                    "STAGE_B_PACK_READY attestation citation(s) cannot remain verification_level='discovered': "
                    + ", ".join(disc_att)
                )

        if getattr(args, "repo_dir", None) and getattr(args, "claims_json_file", None):
            repo_dir = Path(args.repo_dir)
            val_script = repo_dir.resolve() / "scripts" / "validate_claims.py"
            if val_script.exists():
                proc = subprocess.run(
                    [sys.executable, str(val_script), "--root", str(repo_dir.resolve()), "--file", str(Path(args.claims_json_file).resolve())],
                    cwd=str(repo_dir),
                    capture_output=True,
                    text=True,
                )
                if proc.returncode != 0:
                    raise ValueError(f"validate_claims.py failed:\n{proc.stdout}\n{proc.stderr}")

        out_zip = Path(args.out)
        out_zip.parent.mkdir(parents=True, exist_ok=True)
        scan_manifest: Dict[str, Dict[str, Any]] = {}
        for cid, wp in sorted(scans_map.items()):
            b = wp.read_bytes()
            scan_manifest[f"/scans/{args.case_slug}/{cid}.webp"] = {
                "cert_id": cid,
                "bytes": len(b),
                "sha256": hashlib.sha256(b).hexdigest(),
            }

        optional_files = {
            "dossier.md": getattr(args, "dossier_md_file", None),
            "case.md": getattr(args, "case_md_file", None),
            "article.md": getattr(args, "article_md_file", None),
            "monograph.md": getattr(args, "monograph_md_file", None),
            "audit_report.md": getattr(args, "audit_md_file", None),
            "oed_slips.md": getattr(args, "oed_md_file", None),
            "claims.json": getattr(args, "claims_json_file", None),
            "prior_art_baselines.json": getattr(args, "prior_art_json_file", None),
            "corpus_search_summary.json": getattr(args, "corpus_summary_json_file", None),
        }
        opt_payloads: Dict[str, str] = {}
        for arc_name, src_path in optional_files.items():
            if src_path:
                if not Path(src_path).is_file():
                    raise ValueError(f"Missing input for {arc_name}: {src_path}")
                txt_payload = Path(src_path).read_text(encoding="utf-8")
                bad_tok = find_disallowed_workspace_token(txt_payload, check_raw_drive_ids=True)
                if bad_tok:
                    raise ValueError(
                        f"Public hygiene check failed in {arc_name}: disallowed workspace or Drive identifier '{bad_tok}'."
                    )
                opt_payloads[arc_name] = txt_payload

        if stage == "pass2" and next_status == "STAGE_B_PACK_READY":
            claims_payload = opt_payloads.get("claims.json", "")
            if not claims_payload.strip():
                raise ValueError("STAGE_B_PACK_READY requires a nonempty --claims-json-file.")
            floor_errs = validate_claims_verification_floor_local(claims_payload, citations)
            if floor_errs:
                raise ValueError("Claim verification floor check failed:\n - " + "\n - ".join(floor_errs))
            previous = check_publication_history(claims_payload, args.case_slug, getattr(args, "repo_dir", None))
            root = Path(args.repo_dir).resolve() if args.repo_dir else Path(__file__).resolve().parent.parent
            validate_sources(citations=citations, artifacts=opt_payloads)
            check_frozen_bundle(opt_payloads, citations, scan_manifest, args.case_slug,
                                args.target_id, provisional_block, root, work_dir / "final-review", previous)

        if "article.md" in opt_payloads:
            if stage != "pass2" or next_status != "STAGE_B_PACK_READY":
                raise ValueError("article.md is only accepted with a final Pass 2 submission.")
            validate_article_for_bundle(
                opt_payloads["article.md"], args.case_slug, json.loads(claims_payload), citations, scan_manifest,
                Path(args.repo_dir).resolve() if args.repo_dir else Path(__file__).resolve().parent.parent,
            )

        # Google Drive MCP create_file enforces a 10,000,000-byte Base64 request limit (~7.2 MB binary).
        # Auto-split > 6.2 MB bundles into ordered <= 6.2 MB .dragnet.zip volumes (upload sequentially with waitForPreviousTools=true):
        # volumes 01..N-1 keep run in CLAIMING_DISCOVERY / AUDITING_REDTEAM while uploading scan chunks;
        # final volume 0N carries the last scan chunk + full citations.json + Markdown/claims deliverables and advances status.
        max_vol_bytes = int(getattr(args, "max_volume_bytes", 6_200_000) or 6_200_000)
        cit_by_id = {str(c["id"]): c for c in citations}
        ordered_cids = [str(c["id"]) for c in citations]

        chunks: List[List[str]] = []
        cur_chunk: List[str] = []
        cur_bytes = 180_000  # JSON overhead reserve
        for cid in ordered_cids:
            w_bytes = scans_map[cid].stat().st_size if cid in scans_map else 0
            if cur_chunk and (cur_bytes + w_bytes > max_vol_bytes):
                chunks.append(cur_chunk)
                cur_chunk = []
                cur_bytes = 180_000
            cur_chunk.append(cid)
            cur_bytes += w_bytes + 1_500
        if cur_chunk or not chunks:
            chunks.append(cur_chunk)

        # Ensure final chunk also has room for optional text artifacts + full citations.json
        opt_bytes = sum(len(v.encode("utf-8")) for v in opt_payloads.values()) + len(json.dumps(citations).encode("utf-8"))
        if len(chunks[-1]) > 1:
            last_scan_bytes = sum(scans_map[cid].stat().st_size for cid in chunks[-1] if cid in scans_map)
            if last_scan_bytes + opt_bytes + 150_000 > max_vol_bytes:
                # Split last chunk in half so final volume stays safely under max_vol_bytes
                mid = max(1, len(chunks[-1]) // 2)
                tail_a, tail_b = chunks[-1][:mid], chunks[-1][mid:]
                chunks[-1] = tail_a
                chunks.append(tail_b)

        hold_status = "CLAIMING_DISCOVERY" if stage == "pass1" else "AUDITING_REDTEAM"
        base_name = out_zip.name[:-len(".dragnet.zip")] if out_zip.name.endswith(".dragnet.zip") else out_zip.stem
        volume_paths: List[str] = []
        volume_sizes: List[int] = []

        for idx, cid_group in enumerate(chunks, start=1):
            is_final = idx == len(chunks)
            if len(chunks) == 1:
                vpath = out_zip
            else:
                tag = "final" if is_final else f"part{idx}"
                vpath = out_zip.parent / f"{idx:02d}_{base_name}__{tag}.dragnet.zip"

            v_cits = citations if is_final else [cit_by_id[c] for c in cid_group]
            v_scans = {c: scans_map[c] for c in cid_group if c in scans_map}
            v_manifest = {
                f"/scans/{args.case_slug}/{c}.webp": scan_manifest[f"/scans/{args.case_slug}/{c}.webp"]
                for c in sorted(v_scans)
            }
            v_meta: Dict[str, Any] = {
                "schema_version": "dragnet_outbox_v1",
                "job_type": stage,
                "created_at": _now_iso(),
                "volume_index": idx,
                "volume_count": len(chunks),
                "target_id": (args.target_id or "AUTO").upper(),
                "run_id": args.run_id,
                "provisional_block": provisional_block,
                "case_slug": args.case_slug,
                "headword": getattr(args, "headword", None),
                "baseline_year": getattr(args, "baseline_year", None),
                "category": getattr(args, "category", None),
                "proposer_agent": getattr(args, "proposer_agent", None),
                "agent_name": args.agent_name,
                "role": role,
                "next_status": next_status if is_final else hold_status,
                "best_verified_year": getattr(args, "best_verified_year", None) if is_final else None,
                "open_draft_pr": bool(getattr(args, "open_draft_pr", False)) if is_final else False,
                "resume_phase2": bool(getattr(args, "resume_phase2", False)) if idx == 1 else False,
                "notes": getattr(args, "notes", None) if is_final else f"Outbox scan volume {idx}/{len(chunks)} for {args.case_slug}",
            }

            with zipfile.ZipFile(vpath, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("citations.json", json.dumps(v_cits, indent=2, ensure_ascii=False))
                for c, wp in sorted(v_scans.items()):
                    zf.writestr(f"scans/{c}.webp", wp.read_bytes())
                zf.writestr("local_scan_manifest.json", json.dumps(v_manifest, indent=2))
                included_artifacts: List[str] = []
                if is_final:
                    for arc_name, txt_val in opt_payloads.items():
                        zf.writestr(arc_name, txt_val)
                        included_artifacts.append(arc_name)
                v_meta["included_artifacts"] = included_artifacts
                v_meta["citation_count"] = len(v_cits)
                v_meta["webp_count"] = len(v_scans)
                zf.writestr("outbox_job.json", json.dumps(v_meta, indent=2, ensure_ascii=False))

            vsize = vpath.stat().st_size
            volume_paths.append(str(vpath))
            volume_sizes.append(vsize)

        if getattr(args, "manifest_out", None):
            Path(args.manifest_out).write_text(json.dumps(scan_manifest, indent=2), encoding="utf-8")

        return {
            "ok": True,
            "stage": stage,
            "volume_count": len(volume_paths),
            "outbox_zip": volume_paths[-1],
            "outbox_zip_bytes": volume_sizes[-1],
            "volumes": [{"path": vp, "bytes": vs} for vp, vs in zip(volume_paths, volume_sizes)],
            "upload_note": "Upload volumes sequentially (waitForPreviousTools=true) to preserve createdTime order in dragnet_outbox.",
            "outbox_drive_folder_id": OUTBOX_FOLDER_ID,
            "citation_count": len(citations),
            "webp_count": len(scans_map),
        }
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


# ============================================================================
# 5. Block-Prefix Remapper & CLI Entrypoint
# ============================================================================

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

    old_cert = f"CERT-{old_block}-"
    new_cert = f"CERT-{new_block}-"
    old_cert_slug = f"cert-{old_block}-"
    new_cert_slug = f"cert-{new_block}-"
    old_run = f"RUN-{old_block}-"
    new_run = f"RUN-{new_block}-"

    def _sub_str(s: str) -> str:
        return (
            s.replace(old_cert, new_cert)
            .replace(old_cert_slug, new_cert_slug)
            .replace(old_run, new_run)
            .replace(f"CLM-{old_block}-", f"CLM-{new_block}-")
            .replace(f"clm-{old_block}-", f"clm-{new_block}-")
            .replace(f"REV-{old_block}-", f"REV-{new_block}-")
            .replace(f"rev-{old_block}-", f"rev-{new_block}-")
            .replace(f"Case {old_block}", f"Case {new_block}")
        )

    new_citations = json.loads(_sub_str(json.dumps(citations, ensure_ascii=False)))
    rename_dir.mkdir(parents=True, exist_ok=True)
    new_scans: Dict[str, Path] = {}
    for cid, wp in scans_map.items():
        new_cid = _sub_str(cid)
        dst = rename_dir / f"{new_cid}.webp"
        shutil.copy2(wp, dst)
        new_scans[new_cid] = dst

    new_texts = {k: (_sub_str(v) if isinstance(v, str) else v) for k, v in texts.items()}
    return new_citations, new_scans, new_texts


def _self_test() -> int:
    res = score_phonetics_and_variants_local("doozy", donors=["daisey", "duse"], donor_year=1880, baseline_year=1903)
    assert res["consonant_skeleton"].startswith("TS"), res
    rx = re.compile(res["dirty_ocr_regex"], re.IGNORECASE)
    assert rx.search("a real doo-\n zie of a storm")
    assert rx.search("a regular cloozy")

    test_dir = Path("scratch/self_test_batch_sync")
    shutil.rmtree(test_dir, ignore_errors=True)
    test_dir.mkdir(parents=True, exist_ok=True)
    try:
        scans = test_dir / "scans"
        scans.mkdir()
        webp_stub = b"RIFF\x10\x00\x00\x00WEBPVP8 "
        (scans / "CERT-9900-101.webp").write_bytes(webp_stub)
        cits = [
            {
                "id": "CERT-9900-101",
                "slug": "cert-9900-101",
                "case_slug": "testword",
                "headword": "testword",
                "attested_form": "testword",
                "sort_date": "1888-05-01",
                "publication_date": "May 1, 1888",
                "author": "Jane Doe",
                "title": "Test Gazette",
                "publication": "New York: Test Press",
                "page_or_column": "p. 2, col. 1",
                "short_gloss": "Early 1888 testword witness.",
                "record_type": "attestation",
                "verification_level": "agent_verified",
                "publication_year": 1888,
                "source_url": "https://archive.org/details/example1888/page/n10/mode/1up",
                "source_check": {"url": "https://archive.org/details/example1888/page/n10/mode/1up",
                                 "locator": "p. 2, col. 1", "locator_kind": "page", "scan_index": 10,
                                 "printed_year": 1888, "excerpt": "1888 attestation of testword"},
                "verbatim_quote": "An unmistakable 1888 attestation of testword in coherent period newsprint syntax.",
                "masthead_date_verified": True,
                "scan": {
                    "hosted_path": "/scans/testword/CERT-9900-101.webp",
                    "rights_status": "us_public_domain_pre_1931",
                    "rights_note": "Published 1888; US public domain.",
                },
            },
            {
                "id": "CERT-9900-102",
                "slug": "cert-9900-102",
                "case_slug": "testword",
                "headword": "testword",
                "attested_form": "testword",
                "sort_date": "2010-01-01",
                "date_display": "2010",
                "source_publication": "Oxford English Dictionary Online (Oxford University Press)",
                "source_archive": "Oxford English Dictionary",
                "page_and_column": "s.v. testword, n.",
                "short_gloss": "Modern OED3 baseline.",
                "record_type": "contextual_evidence",
                "verification_level": "externally_recognized",
                "external_recognition": "OED3 baseline",
                "publication_year": 2010,
                "source_url": "https://www.oed.com/dictionary/testword_n",
                "source_check": {"url": "https://www.oed.com/dictionary/testword_n",
                                 "locator": "s.v. testword, n.", "locator_kind": "entry",
                                 "dictionary": "OED", "edition": "OED Online 2010", "printed_year": 2010,
                                 "excerpt": "Modern scholarly baseline"},
                "verbatim_quote": "Modern scholarly baseline summary over forty characters for calibration.",
                "masthead_date_verified": True,
                "scan": {
                    "hosted_path": None,
                    "rights_status": "post_1930_external_link_only",
                    "rights_note": "Post-1930 external reference; not hosted.",
                },
            },
        ]
        cjson = test_dir / "cits.json"
        cjson.write_text(json.dumps(cits), encoding="utf-8")
        shard_z = test_dir / "shard_a.zip"
        packed = pack_shard_zip(cjson, scans, shard_z, role="proposer")
        assert packed["citation_count"] == 2 and packed["webp_count"] == 1

        dossier_md = test_dir / "dossier.md"
        dossier_md.write_text("# Dossier\nVerified CERT-9900-101 in 1888.\n", encoding="utf-8")
        p1_zip = test_dir / "pass1__TGT-999__testword.dragnet.zip"
        p1_ns = argparse.Namespace(
            shard_zips=[str(shard_z)],
            target_id="TGT-999",
            run_id="RUN-9900-testword",
            provisional_block=9900,
            case_slug="testword",
            agent_name="gemini-scheduled-proposer",
            next_status="AWAITING_AUDIT",
            dossier_md_file=str(dossier_md),
            case_md_file=None,
            monograph_md_file=None,
            audit_md_file=None,
            oed_md_file=None,
            claims_json_file=None,
            prior_art_json_file=None,
            corpus_summary_json_file=None,
            existing_cert_ids_file=None,
            repo_dir=None,
            best_verified_year=None,
            open_draft_pr=False,
            resume_phase2=False,
            notes=None,
            manifest_out=None,
            out=str(p1_zip),
            scratch_dir=str(test_dir / "p1_work"),
        )
        p1_res = pack_outbox_stage_zip(p1_ns, "pass1")
        assert p1_res["ok"] and p1_zip.exists()

        valid_case_frontmatter = """---
title: 'Testword: An 1888 Gazette Witness'
subtitle: 'Primary-scan verification of the 1888 Gazette printing.'
headword: 'testword'
targetId: 'TGT-999'
caseNumber: 'Case 9900'
ledgerSlug: 'testword'
publicationStatus: 'working_paper'
publicationStatusNote: 'Working paper verified on primary scans.'
pubDate: '2026-12-20'
authorCitation: 'Callahan, Joshua'
priorArtSummary: 'OED Online opens at 2010 (CERT-9900-102).'
earliestKnownAttestation:
  form: 'testword'
  dateDisplay: '2010'
  year: 2010
  source: 'Oxford English Dictionary Online'
  citedIn: 'OED Online'
  url: 'https://www.oed.com/dictionary/testword_n'
  certId: 'CERT-9900-102'
earliestNewDiscovery:
  form: 'testword'
  dateDisplay: 'May 1, 1888'
  year: 1888
  source: 'Test Gazette, p. 2, col. 1'
  location: 'New York'
  antedatingSummary: 'Advances baseline by 122 years.'
  archiveUrl: 'https://archive.org/details/example1888/page/n10/mode/1up'
  certId: 'CERT-9900-101'
establishedFacts:
  - 'Test Gazette prints testword on May 1, 1888 (CERT-9900-101).'
originHypothesis:
  label: 'Origin unresolved'
  summary: 'Available evidence does not establish ultimate coinage.'
  boundaryNote: 'Earlier oral circulation remains possible.'
chronologyTimeline:
  - date: '1888-05-01'
    form: 'testword'
    source: 'Test Gazette, p. 2, col. 1'
    note: 'Verified primary newsprint witness.'
    certId: 'CERT-9900-101'
featuredScanIds:
  - 'CERT-9900-101'
rejectedLeadIds: []
reuseKit:
  wikipediaPrimaryRef: 'Test Gazette, May 1, 1888, p. 2.'
  wikipediaGuidance: 'Cite the 1888 Gazette printing.'
  wiktionaryQuote: '1888 May 1, Test Gazette, p. 2: testword.'
  adsLDispatch: 'Recovered May 1, 1888 Test Gazette witness.'
  oedSlipSummary: 'Submit 1888 Test Gazette antedating.'
---
Verified 2 years and 4 months earlier via CERT-9900-101 and calibrated against CERT-9900-102.
"""
        bad_md_errs = validate_case_markdown_local(
            "---\ntitle: 'testword'\nledgerSlug: 'testword'\nauthorCitation: 'Callahan, Joshua'\n---\nBody\n",
            "testword",
            {"CERT-9900-101", "CERT-9900-102"},
        )
        assert any("featuredScanIds" in e for e in bad_md_errs), bad_md_errs
        assert any("rejectedLeadIds" in e for e in bad_md_errs), bad_md_errs
        assert any("reuseKit" in e for e in bad_md_errs), bad_md_errs

        case_md = test_dir / "case.md"
        case_md.write_text(valid_case_frontmatter, encoding="utf-8")
        p2_zip = test_dir / "pass2__RUN-9900-testword.dragnet.zip"
        p1_ns.case_md_file = str(case_md)
        p1_ns.agent_name = "gemini-scheduled-redteam"
        p1_ns.next_status = "STAGE_B_PACK_READY"
        p1_ns.open_draft_pr = True
        p1_ns.out = str(p2_zip)
        try:
            pack_outbox_stage_zip(p1_ns, "pass2")
        except ValueError as exc:
            assert "discovered" in str(exc)
        else:
            raise AssertionError("Expected STAGE_B_PACK_READY to reject unverified 'discovered' attestations")

        cits_p2 = [dict(c, verification_level="agent_verified") for c in cits]
        cjson_p2 = test_dir / "cits_p2.json"
        cjson_p2.write_text(json.dumps(cits_p2), encoding="utf-8")
        shard_p2 = test_dir / "shard_p2.zip"
        pack_shard_zip(cjson_p2, scans, shard_p2)
        p1_ns.shard_zips = [str(shard_p2)]
        claims_file = test_dir / "claims.json"
        for invalid in (None, "", "{", '{"claims":[]}', '{"claims":[null]}'):
            p1_ns.claims_json_file = None if invalid is None else str(claims_file)
            if invalid is not None:
                claims_file.write_text(invalid, encoding="utf-8")
            try:
                pack_outbox_stage_zip(p1_ns, "pass2")
            except ValueError as exc:
                assert "claims" in str(exc), exc
            else:
                raise AssertionError(f"Expected final Pass 2 to reject claims: {invalid!r}")
        p1_ns.next_status = "AUDITING_REDTEAM"
        p1_ns.claims_json_file = None
        p1_ns.case_md_file = None
        p1_ns.open_draft_pr = False
        assert pack_outbox_stage_zip(p1_ns, "pass2")["ok"]
        p1_ns.next_status = "STAGE_B_PACK_READY"
        p1_ns.case_md_file = str(case_md)
        p1_ns.open_draft_pr = True
        p1_ns.claims_json_file = str(claims_file)
        claims_raw = json.dumps({"claims": [{
            "id": "CLM-9900-001", "lifecycle_status": "active", "assessment": "supported",
            "type": "attestation", "evidence": [{
                "ref": "CERT-9900-101", "relationship": "supports", "directness": "indirect",
            }],
        }]})
        claims_file.write_text(claims_raw, encoding="utf-8")
        p2_res = pack_outbox_stage_zip(p1_ns, "pass2")
        assert p2_res["ok"] and p2_zip.exists()
        with zipfile.ZipFile(p2_zip) as zf:
            assert zf.read("claims.json").decode("utf-8") == claims_raw

        dirty_audit = test_dir / "audit_report.md"
        sample_ws_path = "/" + "working_dir" + "/c_" + "1234567890abcdef" + "/scratch"
        dirty_audit.write_text(f"Audit run inside {sample_ws_path}\n", encoding="utf-8")
        p1_ns.audit_md_file = str(dirty_audit)
        try:
            pack_outbox_stage_zip(p1_ns, "pass2")
        except ValueError as exc:
            assert "audit_report.md" in str(exc)
        else:
            raise AssertionError("Expected pack_outbox_stage_zip to reject dirty audit_report.md")
        p1_ns.audit_md_file = None

        rem_cits, rem_scans, rem_txts = remap_block_prefix(
            9900,
            6400,
            cits,
            {"CERT-9900-101": scans / "CERT-9900-101.webp"},
            {"dossier.md": "Found CERT-9900-101 in RUN-9900-testword"},
            test_dir / "remap",
        )
        assert rem_cits[0]["id"] == "CERT-6400-101"
        assert rem_cits[0]["scan"]["hosted_path"] == "/scans/testword/CERT-6400-101.webp"
        assert "CERT-6400-101" in rem_scans
        assert "CERT-6400-101" in (rem_txts["dossier.md"] or "")
    finally:
        shutil.rmtree(test_dir, ignore_errors=True)

    print("ALL_SELF_TESTS_PASSED (phonetics + Astro CitationRecord normalizer, ./scratch shard+outbox packagers, Case Markdown lint, block remapper)")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="DRAgNEt Zero-Network Outbox Packager & Read-Only Queue Tool")
    sub = ap.add_subparsers(dest="cmd")
    ap.add_argument("--self-test", action="store_true", help="Run offline unit tests inside ./scratch")

    p_phon = sub.add_parser("phonetics", help="Offline local replacement for score_phonetics_and_variants")
    p_phon.add_argument("--headword", required=True)
    p_phon.add_argument("--donors", nargs="*", default=[])
    p_phon.add_argument("--donor-year", type=int, default=None)
    p_phon.add_argument("--baseline-year", type=int, default=None)

    p_fnext = sub.add_parser("fetch-next-target", help="Read-only GET next QUEUED or off-board target brief")
    p_fnext.add_argument("--api-base", default=DEFAULT_API_BASE)
    p_fnext.add_argument("--target", default=None, help="Optional target_id, slug, or off-board headword")
    p_fnext.add_argument("--baseline-year", type=int, default=None, help="Optional baseline year for off-board headwords")
    p_fnext.add_argument("--category", default=None, help="Optional category for off-board headwords")
    p_fnext.add_argument("--out", default="scratch/target_brief.json")

    p_faud = sub.add_parser("fetch-audit-brief", help="Read-only GET AWAITING_AUDIT run brief (defaults to blind=true)")
    p_faud.add_argument("--api-base", default=DEFAULT_API_BASE)
    p_faud.add_argument("--run-id", default=None, help="Optional run_id or slug override")
    p_faud.add_argument("--unblind", action="store_true", help="Fetch full dossier_markdown AFTER blind Red-Team completes")
    p_faud.add_argument("--out", default="scratch/blind_brief.json")

    p_pack = sub.add_parser("pack-shard", help="Validate Schema v3.0 shard JSON + WebPs and build Drive ZIP")
    p_pack.add_argument("--json", required=True, help="Path to shard citations JSON")
    p_pack.add_argument("--scans-dir", default=None, help="Directory of CERT-*.webp plates")
    p_pack.add_argument("--out", required=True, help="Output .zip path")
    p_pack.add_argument("--allow-missing-scans", action="store_true", help="For Red-Team shards that only rebuild changed plates")
    p_pack.add_argument("--role", default="auto", choices=["auto", "proposer", "redteam"], help="Preserve verified levels in redteam/auto mode")

    p_claim = sub.add_parser("pack-outbox-claim", help="Write a compact claim/lock/PR ticket for dragnet_outbox")
    p_claim.add_argument("--action", required=True, choices=["claim_pass1", "lock_pass2", "open_pr"])
    p_claim.add_argument("--target-id", default="AUTO")
    p_claim.add_argument("--case-slug", default=None)
    p_claim.add_argument("--headword", default=None)
    p_claim.add_argument("--baseline-year", type=int, default=None)
    p_claim.add_argument("--category", default=None)
    p_claim.add_argument("--run-id", default=None)
    p_claim.add_argument("--agent-name", required=True)
    p_claim.add_argument("--ready-for-review", action="store_true", help="Open non-draft PR when --action open_pr")
    p_claim.add_argument("--out", required=True)

    for p_name, stg in (("pack-outbox-pass1", "pass1"), ("pack-outbox-pass2", "pass2")):
        po = sub.add_parser(p_name, help=f"Offline outbox packager for {stg} (.dragnet.zip)")
        po.add_argument("--target-id", default="AUTO", help="Board TGT-NNN or AUTO for unseeded off-board words")
        po.add_argument("--headword", default=None, help="Optional display headword for off-board words")
        po.add_argument("--baseline-year", type=int, default=None, help="Optional baseline year for off-board words")
        po.add_argument("--category", default=None, help="Optional category for off-board words")
        po.add_argument("--proposer-agent", default=None, help="Optional Pass 1 proposer agent identifier for direct Pass 2 off-board bundles")
        po.add_argument("--run-id", default=None)
        po.add_argument("--provisional-block", type=int, default=None)
        po.add_argument("--case-slug", required=True)
        po.add_argument("--agent-name", required=True)
        po.add_argument("--shard-zips", nargs="+", required=True)
        po.add_argument("--next-status", default=None)
        po.add_argument("--dossier-md-file", default=None)
        po.add_argument("--case-md-file", default=None)
        if stg == "pass2":
            po.add_argument("--article-md-file", help="Audited companion Word Story for the final case bundle")
        po.add_argument("--monograph-md-file", default=None)
        po.add_argument("--audit-md-file", default=None)
        po.add_argument("--oed-md-file", default=None)
        po.add_argument("--claims-json-file", default=None)
        po.add_argument("--prior-art-json-file", default=None)
        po.add_argument("--corpus-summary-json-file", default=None)
        po.add_argument("--existing-cert-ids-file", default=None)
        po.add_argument("--repo-dir", default=None, help="Repository with staged claims and installed article validator dependencies")
        po.add_argument("--best-verified-year", type=int, default=None)
        po.add_argument("--notes", default=None)
        po.add_argument("--open-draft-pr", action="store_true")
        po.add_argument("--resume-phase2", action="store_true")
        po.add_argument("--manifest-out", default=None)
        po.add_argument("--scratch-dir", default="scratch/outbox_pack_work")
        po.add_argument("--max-volume-bytes", type=int, default=6_200_000, help="Auto-split volumes <= 6.2 MB for Drive MCP 10 MB Base64 limit")
        po.add_argument("--out", required=True, help="Output .dragnet.zip path")

    args = ap.parse_args(argv)
    if args.self_test:
        return _self_test()
    if args.cmd == "phonetics":
        print(json.dumps(
            score_phonetics_and_variants_local(args.headword, args.donors, args.donor_year, args.baseline_year),
            indent=2,
        ))
        return 0
    if args.cmd == "fetch-next-target":
        res = fetch_next_target_readonly(args.api_base, args.target, args.baseline_year, args.category)
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
        print(json.dumps({"ok": True, "source": res.get("source"), "out": str(out_p), "queued_target": res.get("queued_target")}, indent=2))
        return 0
    if args.cmd == "fetch-audit-brief":
        res = fetch_audit_brief_readonly(args.api_base, args.run_id, blind=not args.unblind)
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
        print(json.dumps({"ok": True, "blind_audit": not args.unblind, "out": str(out_p)}, indent=2))
        return 0
    if args.cmd == "pack-shard":
        res = pack_shard_zip(
            Path(args.json),
            Path(args.scans_dir) if args.scans_dir else None,
            Path(args.out),
            allow_missing_pre1931_scans=args.allow_missing_scans,
            role=args.role,
        )
        print(json.dumps(res, indent=2))
        return 0
    if args.cmd == "pack-outbox-claim":
        print(json.dumps(pack_outbox_claim(args), indent=2))
        return 0
    if args.cmd == "pack-outbox-pass1":
        print(json.dumps(pack_outbox_stage_zip(args, "pass1"), indent=2))
        return 0
    if args.cmd == "pack-outbox-pass2":
        print(json.dumps(pack_outbox_stage_zip(args, "pass2"), indent=2))
        return 0

    ap.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
