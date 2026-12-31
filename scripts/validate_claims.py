#!/usr/bin/env python3
"""
validate_claims.py (DRAgNEt Claim-Level Evidence Architecture v1.0 — Thin Python Shim)
--------------------------------------------------------------------------------------
Lightweight Python 3 stdlib compatibility shim over canonical `scripts/validate-claims.mjs`.
Eliminates ~74 KB of duplicated validation, cycle-detection, chronological precision, and
three-layer SHA-256 hashing code while preserving 100% of the Python module and CLI API
consumed by `add_case.py`, `poll_drive_outbox.py`, `package_release_assets.py`,
`record_claim_review.py`, `record_human_verification.py`, `validate_submission.py`,
`verify_release_fingerprints.py`, `10_dragnet_batch_sync.py`, and `test_publication.py`.
"""
from __future__ import annotations

import argparse
import calendar
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path
from typing import Any

DEFAULT_ROOT = Path(__file__).resolve().parent.parent
NODE_VALIDATOR_MJS = Path(__file__).resolve().parent / "validate-claims.mjs"

DOCUMENTARY_TYPES = {
    "attestation",
    "antedating",
    "negative_evidence",
    "source_relationship",
}
INTERPRETIVE_TYPES = {
    "semantic",
    "historical_context",
    "transmission",
    "derivation",
    "phonological",
    "rebuttal",
}
VALID_CLAIM_TYPES = DOCUMENTARY_TYPES | INTERPRETIVE_TYPES
VALID_ASSESSMENTS = {
    "unassessed",
    "supported",
    "partially_supported",
    "inconclusive",
    "contradicted",
}
UNRESOLVED_ASSESSMENTS = {"unassessed", "partially_supported", "inconclusive"}
VALID_REVIEW_STATUSES = {
    "unreviewed",
    "agent_reviewed",
    "independently_agent_reviewed",
    "human_reviewed",
}
VALID_LIFECYCLE_STATUSES = {"active", "superseded", "withdrawn"}
VALID_REVIEWER_KINDS = {"agent", "independent_agent", "human"}
VALID_REVIEW_SCOPES = {
    "structural",
    "transcription",
    "archival",
    "baseline",
    "linguistic_argument",
}
VALID_RECOMMENDATIONS = {
    "uphold",
    "revise",
    "downgrade",
    "contradict",
    "withdraw",
    "needs_human_review",
}

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CASE_NUMBER_RE = re.compile(r"^Case (\d{3,})$")
TARGET_ID_RE = re.compile(r"^TGT-\d{3,}$")
CLAIM_ID_RE = re.compile(r"^CLM-(\d{3,})-(\d{3})$")
CLAIM_SLUG_RE = re.compile(r"^clm-\d{3,}-\d{3}$")
CERT_ID_RE = re.compile(r"^CERT-\d{3,}-\d{3}[A-Za-z]?$")
REVIEW_ID_RE = re.compile(r"^REV-\d{3,}-\d{3}-\d{2,3}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")

FORBIDDEN_SCORE_KEY_RE = re.compile(
    r"(?:confidence|probability|likelihood|certainty_score|bayesian|posterior|prior_score|slpl_score|jw_score)",
    re.IGNORECASE,
)
WORKSPACE_LEAK_RE = re.compile(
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
            r"\bwt-agent-\d+\b",
            r"\bc_[0-9a-f]{12,}\b",
        ]
    ),
    re.IGNORECASE,
)
RAW_GDRIVE_ID_RE = re.compile(
    r"(?<![A-Za-z0-9_/-])(?:1[A-Za-z0-9_-]{27,49}|0B[A-Za-z0-9_-]{26,48})(?![A-Za-z0-9_/-])"
)
DECIMAL_YEAR_RE = re.compile(r"(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)", re.IGNORECASE)
RAW_SCORE_RE = re.compile(
    r"\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity|confidence(?:_score)?)\s*(?:=|:)\s*\d\.\d{2,4}\b",
    re.IGNORECASE,
)
PCT_CONFIDENCE_RE = re.compile(
    r"\b\d{1,3}(?:\.\d+)?%\s*(?:confidence|certain|probability|likely)\b",
    re.IGNORECASE,
)
NON_HUMAN_REVIEWER_RE = re.compile(
    r"\b(?:agent|bot|claude|gpt|gemini|llm|openai|anthropic|dragnet|pipeline|automated|system)\b",
    re.IGNORECASE,
)
HUMAN_NAME_RE = re.compile(r"[A-Za-z]{2,}\s+[A-Za-z]{2,}")
WHITESPACE_COLLAPSE_RE = re.compile(
    r"[\t\n\v\f\r \u00a0\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+"
)


def _resolve_node_bin() -> str:
    override = os.environ.get("DRAGNET_NODE_BIN")
    if override:
        return override
    found = shutil.which("node")
    if found:
        return found
    raise RuntimeError("Node.js binary ('node') not found on PATH; required by validate-claims.mjs")


def _run_node_validator(args: list[str], stdin_payload: dict[str, Any] | None = None) -> tuple[int, str, str]:
    cmd = [_resolve_node_bin(), str(NODE_VALIDATOR_MJS), *args]
    stdin_text = json.dumps(stdin_payload, ensure_ascii=False) if stdin_payload is not None else None
    proc = subprocess.run(
        cmd,
        input=stdin_text,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return proc.returncode, proc.stdout, proc.stderr


def review_policy_issues(pairs: list[dict[str, Any]], *, checks_only=False) -> list[list[str]]:
    code, stdout, stderr = _run_node_validator(["--review-policy-stdin"], {"pairs": pairs, "checksOnly": checks_only})
    if code:
        raise RuntimeError(f"Review preflight failed: {stderr}")
    return json.loads(stdout)


def find_workspace_or_drive_leak(text: Any) -> str | None:
    s = "" if text is None else str(text)
    m = WORKSPACE_LEAK_RE.search(s)
    if m:
        return m.group(0)
    for gm in RAW_GDRIVE_ID_RE.finditer(s):
        tok = gm.group(0)
        if re.search(r"[A-Z]", tok) and re.search(r"[a-z]", tok) and re.search(r"\d", tok):
            return tok
    return None


def normalize_text(value: Any) -> str:
    raw = "" if value is None else str(value)
    nfc = unicodedata.normalize("NFC", raw)
    return WHITESPACE_COLLAPSE_RE.sub(" ", nfc).strip()


def canonical_json(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            raise ValueError(f"Non-finite number in canonical_json: {value}")
        return json.dumps(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(item) for item in value) + "]"
    if isinstance(value, dict):
        sorted_keys = sorted((str(k) for k in value.keys()), key=lambda s: [ord(ch) for ch in s])
        pairs = [f"{json.dumps(k, ensure_ascii=False)}:{canonical_json(value[k])}" for k in sorted_keys]
        return "{" + ",".join(pairs) + "}"
    raise TypeError(f"Unsupported value type in canonical_json: {type(value)!r}")


def is_valid_iso_calendar_date(date_str: Any) -> bool:
    if not isinstance(date_str, str):
        return False
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", date_str)
    if not m:
        return False
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if year < 1000 or year > 2999 or month < 1 or month > 12:
        return False
    return 1 <= day <= calendar.monthrange(year, month)[1]


def read_scan_manifest(public_dir: Path) -> dict[str, dict[str, Any]]:
    manifest: dict[str, dict[str, Any]] = {}
    pub = Path(public_dir)
    base_path = pub / "data" / "r2-scan-manifest.json"
    if base_path.exists():
        data = json.loads(base_path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            manifest.update(data)
    per_case_dir = pub / "data" / "r2-scan-manifests"
    if per_case_dir.is_dir():
        for mf in sorted(per_case_dir.glob("*.json")):
            data = json.loads(mf.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                manifest.update(data)
    return manifest


def compute_citation_material_fingerprint(
    citation: dict[str, Any],
    public_dir: Path,
    scan_hash_cache: dict[Path, str] | None = None,
    scan_manifest: dict[str, dict[str, Any]] | None = None,
) -> str:
    del scan_hash_cache, scan_manifest
    cid = str(citation.get("id") or "__single__")
    payload_cit = dict(citation)
    payload_cit["id"] = cid
    rc, out, err = _run_node_validator(
        ["--eval-context-stdin"],
        stdin_payload={
            "citations": [payload_cit],
            "claims": [],
            "publicDir": str(Path(public_dir).resolve()),
        },
    )
    if rc != 0:
        raise RuntimeError(f"validate-claims.mjs --eval-context-stdin failed:\n{err}\n{out}")
    parsed = json.loads(out)
    return str(parsed["citationFingerprints"][cid])


class FingerprintContext:
    """In-memory fingerprint evaluation context backed by canonical `validate-claims.mjs`."""

    def __init__(
        self,
        citation_by_id: dict[str, dict[str, Any]],
        claim_by_id: dict[str, dict[str, Any]],
        public_dir: Path,
    ) -> None:
        self.citation_by_id = citation_by_id
        self.claim_by_id = claim_by_id
        self.public_dir = Path(public_dir).resolve()
        self.citation_fp_cache: dict[str, str] = {}
        self.content_fp_cache: dict[str, str] = {}
        self.evidence_fp_cache: dict[str, dict[str, str]] = {}
        self._hydrated = False

    def _ensure_hydrated(self) -> None:
        if self._hydrated:
            return
        rc, out, err = _run_node_validator(
            ["--eval-context-stdin"],
            stdin_payload={
                "citations": list(self.citation_by_id.values()),
                "claims": list(self.claim_by_id.values()),
                "publicDir": str(self.public_dir),
            },
        )
        if rc != 0:
            raise RuntimeError(f"validate-claims.mjs --eval-context-stdin failed:\n{err}\n{out}")
        parsed = json.loads(out)
        self.citation_fp_cache.update(parsed.get("citationFingerprints") or {})
        self.content_fp_cache.update(parsed.get("contentFingerprints") or {})
        self.evidence_fp_cache.update(parsed.get("evidenceFingerprints") or {})
        self._hydrated = True

    def evaluate_claim(self, claim: dict[str, Any]) -> tuple[str, dict[str, str]]:
        self._ensure_hydrated()
        cid = str(claim.get("id") or "")
        if cid and cid in self.claim_by_id and self.claim_by_id[cid] is claim and cid in self.content_fp_cache:
            return self.content_fp_cache[cid], dict(self.evidence_fp_cache.get(cid) or {})
        rc, out, err = _run_node_validator(
            ["--eval-context-stdin"],
            stdin_payload={
                "citations": list(self.citation_by_id.values()),
                "claims": list(self.claim_by_id.values()),
                "targetClaim": claim,
                "publicDir": str(self.public_dir),
            },
        )
        if rc != 0:
            raise RuntimeError(f"validate-claims.mjs --eval-context-stdin failed:\n{err}\n{out}")
        tr = json.loads(out)["targetResult"]
        return str(tr["contentFingerprint"]), dict(tr["evidenceFingerprints"])


def compute_claim_evidence_fingerprints(
    claim: dict[str, Any],
    ctx: FingerprintContext,
    visiting: set[str] | None = None,
) -> dict[str, str]:
    del visiting
    _, ev = ctx.evaluate_claim(claim)
    return ev


def compute_claim_content_fingerprint(
    claim: dict[str, Any],
    ctx: FingerprintContext,
    visiting: set[str] | None = None,
) -> str:
    del visiting
    fp, _ = ctx.evaluate_claim(claim)
    return fp


def compute_all_fingerprints(
    root_dir: Path = DEFAULT_ROOT,
    claims_dir: Path | None = None,
    ledgers_dir: Path | None = None,
    public_dir: Path | None = None,
) -> tuple[dict[str, str], dict[str, dict[str, str]]]:
    args = ["--compute-fingerprints-json", "--root", str(Path(root_dir).resolve())]
    if public_dir is not None:
        args.extend(["--public-dir", str(Path(public_dir).resolve())])
    if claims_dir is not None:
        args.extend(["--claims-dir", str(Path(claims_dir).resolve())])
    if ledgers_dir is not None:
        args.extend(["--ledgers-dir", str(Path(ledgers_dir).resolve())])
    rc, out, err = _run_node_validator(args)
    if rc != 0:
        raise RuntimeError(f"validate-claims.mjs --compute-fingerprints-json failed:\n{err}\n{out}")
    parsed = json.loads(out)
    return dict(parsed["contentFingerprints"]), dict(parsed["evidenceFingerprints"])


def stamp_claim_ledger_fingerprints(
    target_paths: list[str | Path],
    root_dir: Path = DEFAULT_ROOT,
    claims_dir: Path | None = None,
    ledgers_dir: Path | None = None,
    public_dir: Path | None = None,
) -> dict[str, int]:
    args = ["--json", "--root", str(Path(root_dir).resolve())]
    if public_dir is not None:
        args.extend(["--public-dir", str(Path(public_dir).resolve())])
    if claims_dir is not None:
        args.extend(["--claims-dir", str(Path(claims_dir).resolve())])
    if ledgers_dir is not None:
        args.extend(["--ledgers-dir", str(Path(ledgers_dir).resolve())])
    for tp in target_paths:
        args.extend(["--stamp-fingerprints", str(Path(tp).resolve())])
    rc, out, err = _run_node_validator(args)
    if rc != 0:
        raise RuntimeError(f"validate-claims.mjs --stamp-fingerprints failed:\n{err}\n{out}")
    stamped = json.loads(out)
    return {
        "files_stamped": int(stamped["filesStamped"]),
        "claims_stamped": int(stamped["claimsStamped"]),
    }


def validate_claims(
    root_dir: Path = DEFAULT_ROOT,
    claims_dir: Path | None = None,
    ledgers_dir: Path | None = None,
    cases_dir: Path | None = None,
    public_dir: Path | None = None,
    open_questions_path: Path | None = None,
    files: list[str | Path] | None = None,
    allow_empty: bool = False,
    require_all_cases: bool = False,
) -> dict[str, Any]:
    args = ["--json", "--root", str(Path(root_dir).resolve())]
    if public_dir is not None:
        args.extend(["--public-dir", str(Path(public_dir).resolve())])
    if claims_dir is not None:
        args.extend(["--claims-dir", str(Path(claims_dir).resolve())])
    if ledgers_dir is not None:
        args.extend(["--ledgers-dir", str(Path(ledgers_dir).resolve())])
    if cases_dir is not None:
        args.extend(["--cases-dir", str(Path(cases_dir).resolve())])
    if open_questions_path is not None:
        args.extend(["--open-questions-path", str(Path(open_questions_path).resolve())])
    if allow_empty:
        args.append("--allow-empty")
    if require_all_cases:
        args.append("--require-all-cases")
    for f in files or []:
        args.extend(["--file", str(Path(f).resolve())])
    rc, out, err = _run_node_validator(args)
    if not out.strip():
        raise RuntimeError(f"validate-claims.mjs returned empty output (rc={rc}):\n{err}")
    return json.loads(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description="Validate DRAgNEt v1.0 Claim Ledgers (delegates to canonical scripts/validate-claims.mjs)."
    )
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Repository root directory")
    ap.add_argument("--public-dir", type=Path, default=None, help="Override public directory")
    ap.add_argument("--claims-dir", type=Path, default=None, help="Override public/claims directory")
    ap.add_argument("--ledgers-dir", type=Path, default=None, help="Override public/ledgers directory")
    ap.add_argument("--cases-dir", type=Path, default=None, help="Override src/content/cases directory")
    ap.add_argument("--file", action="append", default=[], help="Validate specific claim JSON file(s)")
    ap.add_argument(
        "--stamp-fingerprints",
        action="append",
        default=[],
        help="Stamp canonical SHA-256 content_fingerprint digests on target file(s) or directory",
    )
    ap.add_argument("--allow-empty", action="store_true", help="Pass when zero claim ledgers exist")
    ap.add_argument("--require-all-cases", action="store_true", help="Require every published case to have a claim ledger")
    ap.add_argument("--json", action="store_true", help="Emit JSON validation result")
    args = ap.parse_args(argv)

    if args.stamp_fingerprints:
        stamped = stamp_claim_ledger_fingerprints(
            args.stamp_fingerprints,
            root_dir=args.root,
            claims_dir=args.claims_dir,
            ledgers_dir=args.ledgers_dir,
            public_dir=args.public_dir,
        )
        if args.json:
            print(json.dumps(stamped, indent=2))
        else:
            print(
                f"STAMPED_CLAIM_FINGERPRINTS ({stamped['claims_stamped']} claims across {stamped['files_stamped']} file(s))."
            )
        return 0

    res = validate_claims(
        root_dir=args.root,
        claims_dir=args.claims_dir,
        ledgers_dir=args.ledgers_dir,
        cases_dir=args.cases_dir,
        public_dir=args.public_dir,
        files=args.file or None,
        allow_empty=args.allow_empty,
        require_all_cases=args.require_all_cases,
    )
    if args.json:
        print(json.dumps(res, indent=2, ensure_ascii=False))
        return 0 if res["ok"] else 1

    if not res["ok"]:
        print(f"CLAIM_VALIDATION_FAILED with {len(res['errors'])} error(s):", file=sys.stderr)
        for e in res["errors"]:
            print(f"  - {e}", file=sys.stderr)
        return 1

    st = res["stats"]
    print(
        f"CLAIM_SCHEMA_AND_GRAPH_CHECKS_PASSED ({st['claimLedgers']}/{st['publishedCases']} case claim ledgers, "
        f"{st['totalClaims']} claims [{st['activeClaims']} active], {st['reviews']} reviews [{st['staleReviews']} stale])."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
