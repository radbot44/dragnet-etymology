#!/usr/bin/env python3
"""
cross_family_paleography.py (DRAgNEt Cross-Family Paleography Exporter & Importer)
----------------------------------------------------------------------------------
Provider-agnostic CLI workflow for decorrelating VLM/LLM paleographic and archival
review priors across distinct model families without embedding third-party API keys
or SDK calls inside repository scripts.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any
from zipfile import ZIP_DEFLATED, ZipFile

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import record_claim_review  # noqa: E402
import validate_claims  # noqa: E402

BUNDLE_SCHEMA = "dragnet-paleography-bundle-v1"
PUBLIC_ORIGIN_DEFAULT = "https://dragnet.callahan.here"
EARLY_MODERN_GLYPH_RE = re.compile(r"[ſæœÆŒẽõãĩũāēīōū]|vv", re.UNICODE)


def infer_model_family(model_version: str | None) -> str | None:
    """Normalize a `model_version` string into a canonical vendor/architecture family."""
    if not model_version or not isinstance(model_version, str):
        return None
    s = model_version.strip().lower()
    if not s:
        return None
    if "/" in s:
        prefix, rest = s.split("/", 1)
        if prefix in {"anthropic", "openai", "google", "meta", "meta-llama", "mistralai", "qwen", "deepseek", "x-ai"}:
            s = rest or prefix
    if s.startswith(("gemini", "gemma", "palm", "google")):
        return "gemini"
    if s.startswith(("claude", "anthropic")):
        return "anthropic"
    if s.startswith(("gpt-", "gpt4", "gpt5", "chatgpt", "openai")) or re.match(r"^o[134](?:$|[-_])", s):
        return "openai"
    if s.startswith(("llama", "meta-llama")):
        return "meta"
    if s.startswith(("mistral", "mixtral", "pixtral")):
        return "mistral"
    if s.startswith("qwen"):
        return "qwen"
    if s.startswith("deepseek"):
        return "deepseek"
    if s.startswith("grok"):
        return "xai"
    token = re.split(r"[-_/:0-9.]", s)[0].strip()
    return token or s


def _non_stale_upholding_families(
    claim: dict[str, Any],
    live_content_fp: str,
    live_ev_fps: dict[str, str],
) -> list[str]:
    ev_json = validate_claims.canonical_json(live_ev_fps)
    families: set[str] = set()
    for rev in claim.get("reviews") or []:
        if not isinstance(rev, dict):
            continue
        if rev.get("claim_revision") != claim.get("revision") or rev.get("recommendation") != "uphold":
            continue
        if rev.get("reviewer_kind") == "human":
            continue
        mfp = str(rev.get("material_fingerprint_at_review") or "")
        efp = rev.get("evidence_fingerprints_at_review")
        is_stale = mfp != live_content_fp or not isinstance(efp, dict) or validate_claims.canonical_json(efp) != ev_json
        if is_stale:
            continue
        fam = infer_model_family(rev.get("model_version"))
        if fam:
            families.add(fam)
    return sorted(families)


def _is_paleographic_candidate(
    claim: dict[str, Any],
    citations_by_id: dict[str, dict[str, Any]],
    max_year: int,
    include_post_cutoff_principal: bool,
) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    ctype = str(claim.get("type") or "")
    if ctype not in {"attestation", "antedating", "source_relationship"}:
        return False, reasons

    cert_refs = [
        str(e.get("ref"))
        for e in (claim.get("evidence") or [])
        if isinstance(e, dict) and str(e.get("ref") or "").startswith("CERT-")
    ]
    for ref in cert_refs:
        cit = citations_by_id.get(ref)
        if not cit:
            continue
        yr = cit.get("publication_year")
        if isinstance(yr, int) and yr <= max_year:
            reasons.append(f"pre-{max_year + 1}_witness:{ref}({yr})")
        quote = str(cit.get("verbatim_quote") or "")
        if EARLY_MODERN_GLYPH_RE.search(quote):
            reasons.append(f"paleographic_glyphs:{ref}")

    if claim.get("is_principal") is True and (reasons or include_post_cutoff_principal):
        reasons.append("principal_documentary_hinge")

    return len(reasons) > 0, sorted(set(reasons))


PROMPT_RUBRIC_MD = """# Blind Cross-Family Paleographic & Archival Verification Bundle

Evaluate each exported claim in `manifest.json` strictly from the linked archival page scans,
bibliographic coordinates, and verbatim diplomatic quotes—without assuming prior AI reviews are correct.

## Verification Checklist per Claim
1. **Printed Masthead & Edition Date**: Confirm the printed issue masthead, running header, or edition
   colophon matches `date_display` / `masthead_year` (watch for bound-serial `catalog_year` misdates).
2. **Letter-by-Letter Diplomatic Ink Check**: Compare `attested_form` and `verbatim_quote` against zoomed
   page ink, paying close attention to Early Modern blackletter minims (`m`/`in`/`ni`/`un`), long-`ſ` vs. `f`,
   `c`/`t` and `r`/`t` broken-type confusions, nasal tilde/macron contractions, and column-wrap hyphens.
3. **Proper-Name / Homograph & Scope Boundary**: Check whether the token is a surname, ship/school/venue
   proper designation, or genuine lexical use, and verify `evidence_boundary.does_not_establish` is respected.

## Output Format (`verdicts.json`)
Copy `verdicts.template.json` to `verdicts.json` and fill every record:
- `reviewer_id`: Non-empty audit identifier (e.g. `"Cross-Family Paleography Audit (Claude)"`).
- `model_version`: Exact non-Gemini model version string (e.g. `"claude-opus-4-6"`, `"o3-2026-04"`).
- `prompt_version`, `review_scopes`, `inspected_evidence_refs`: identify instructions, checks and inspected witnesses explicitly.
- `recommendation`: One of `"uphold"`, `"revise"`, `"downgrade"`, `"contradict"`, `"withdraw"`, `"needs_human_review"`.
- `findings`: Specific paleographic and bibliographic observations grounded in the inspected witnesses.
- `objections`: Empty array `[]` on clean `"uphold"`, or concrete paleographic/date discrepancies.
"""


def cmd_export(args: argparse.Namespace) -> int:
    root = Path(args.root).resolve()
    pub_dir = root / "public"
    claims_dir = pub_dir / "claims"
    ledgers_dir = pub_dir / "ledgers"
    scan_manifest = validate_claims.read_scan_manifest(pub_dir)

    citations_by_id: dict[str, dict[str, Any]] = {}
    for lf in sorted(ledgers_dir.glob("*.json")):
        ld = json.loads(lf.read_text(encoding="utf-8"))
        for cit in ld.get("citations") or []:
            if isinstance(cit, dict) and isinstance(cit.get("id"), str):
                citations_by_id[cit["id"]] = cit

    content_fps, ev_fps = validate_claims.compute_all_fingerprints(
        root_dir=root,
        claims_dir=claims_dir,
        ledgers_dir=ledgers_dir,
        public_dir=pub_dir,
    )

    requested_slugs = {s.strip().lower() for s in (args.slug or []) if s.strip()}
    requested_claims = {c.strip().upper() for c in (args.claim_id or []) if c.strip()}

    items: list[dict[str, Any]] = []
    for cf in sorted(claims_dir.glob("*.json")):
        slug = cf.stem
        if requested_slugs and slug.lower() not in requested_slugs:
            continue
        cdata = json.loads(cf.read_text(encoding="utf-8"))
        for clm in cdata.get("claims") or []:
            if not isinstance(clm, dict) or clm.get("lifecycle_status") != "active":
                continue
            cid = str(clm.get("id") or "")
            if requested_claims and cid not in requested_claims:
                continue
            if not requested_claims:
                if clm.get("review_status") == "human_reviewed":
                    continue
                if clm.get("assessment") not in {"supported", "partially_supported"}:
                    continue

            live_fp = content_fps[cid]
            live_ev = ev_fps[cid]
            fams = _non_stale_upholding_families(clm, live_fp, live_ev)
            if not requested_claims and len(fams) >= 2:
                continue

            if requested_claims:
                qualifies, reasons = True, ["explicit_claim_id"]
            else:
                qualifies, reasons = _is_paleographic_candidate(
                    clm,
                    citations_by_id=citations_by_id,
                    max_year=args.max_year,
                    include_post_cutoff_principal=not args.pre_cutoff_only,
                )
            if not qualifies:
                continue

            cert_refs = sorted(
                {
                    str(e.get("ref"))
                    for e in (clm.get("evidence") or [])
                    if isinstance(e, dict) and str(e.get("ref") or "").startswith("CERT-")
                }
            )
            witnesses: list[dict[str, Any]] = []
            for cref in cert_refs:
                cit = citations_by_id.get(cref)
                if not cit:
                    continue
                hosted = (cit.get("scan") or {}).get("hosted_path")
                r2_meta = scan_manifest.get(str(hosted)) if hosted else None
                witnesses.append(
                    {
                        "cert_id": cref,
                        "record_type": cit.get("record_type"),
                        "attested_form": cit.get("attested_form"),
                        "date_display": cit.get("date_display"),
                        "publication_year": cit.get("publication_year"),
                        "catalog_year": cit.get("catalog_year"),
                        "masthead_year": cit.get("masthead_year"),
                        "masthead_date_verified": cit.get("masthead_date_verified"),
                        "source_publication": cit.get("source_publication"),
                        "page_and_column": cit.get("page_and_column"),
                        "verbatim_quote": cit.get("verbatim_quote"),
                        "source_url": cit.get("source_url"),
                        "hosted_path": hosted,
                        "hosted_scan_url": f"{args.public_origin.rstrip('/')}{hosted}" if hosted else None,
                        "scan_sha256": r2_meta.get("sha256") if isinstance(r2_meta, dict) else None,
                    }
                )

            items.append(
                {
                    "claim_id": cid,
                    "case_slug": slug,
                    "headword": clm.get("headword"),
                    "claim_type": clm.get("type"),
                    "assessment": clm.get("assessment"),
                    "is_principal": bool(clm.get("is_principal")),
                    "claim_revision": clm.get("revision"),
                    "selection_reasons": reasons,
                    "short_label": clm.get("short_label"),
                    "statement": clm.get("statement"),
                    "evidence_boundary": clm.get("evidence_boundary"),
                    "antedating_baseline": clm.get("antedating_baseline"),
                    "material_fingerprint_at_export": live_fp,
                    "evidence_fingerprints_at_export": live_ev,
                    "existing_upholding_families": fams,
                    "review_snapshot": record_claim_review.review_snapshot(clm, live_fp, live_ev),
                    "evidence_refs": [e["ref"] for e in clm["evidence"]],
                    "witnesses": witnesses,
                }
            )
            if args.limit and len(items) >= args.limit:
                break
        if args.limit and len(items) >= args.limit:
            break

    manifest = {
        "schema": BUNDLE_SCHEMA,
        "exported_at": dt.date.today().isoformat(),
        "public_origin": args.public_origin.rstrip("/"),
        "total_items": len(items),
        "items": items,
    }

    template = [
        {
            "claim_id": it["claim_id"],
            "reviewer_id": "",
            "model_version": "",
            "prompt_version": "",
            "review_date": "",
            "review_scopes": [],
            "inspected_evidence_refs": [],
            "review_checks": {},
            "recommendation": "",
            "findings": "",
            "objections": [],
        }
        for it in items
    ]

    out_target = Path(args.out).resolve()
    if args.zip or out_target.suffix.lower() == ".zip":
        if out_target.suffix.lower() != ".zip":
            out_target = out_target.with_suffix(".zip")
        out_target.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(out_target, "w", compression=ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
            zf.writestr("verdicts.template.json", json.dumps(template, indent=2, ensure_ascii=False) + "\n")
            zf.writestr("PROMPT_INSTRUCTIONS.md", PROMPT_RUBRIC_MD)
            if args.copy_local_scans:
                for it in items:
                    for w in it["witnesses"]:
                        hp = w.get("hosted_path")
                        if hp:
                            local_scan = pub_dir / str(hp).lstrip("/")
                            if local_scan.is_file():
                                zf.write(local_scan, f"scans/{local_scan.name}")
    else:
        out_target.mkdir(parents=True, exist_ok=True)
        (out_target / "manifest.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        (out_target / "verdicts.template.json").write_text(
            json.dumps(template, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        (out_target / "PROMPT_INSTRUCTIONS.md").write_text(PROMPT_RUBRIC_MD, encoding="utf-8")
        if args.copy_local_scans:
            scans_out = out_target / "scans"
            for it in items:
                for w in it["witnesses"]:
                    hp = w.get("hosted_path")
                    if hp:
                        local_scan = pub_dir / str(hp).lstrip("/")
                        if local_scan.is_file():
                            scans_out.mkdir(parents=True, exist_ok=True)
                            shutil.copy2(local_scan, scans_out / local_scan.name)

    print(f"EXPORTED_PALEOGRAPHY_BUNDLE ({len(items)} claim hinges -> {out_target})")
    return 0


def _load_bundle_manifest(bundle_path: Path) -> dict[str, Any]:
    if bundle_path.is_dir():
        return json.loads((bundle_path / "manifest.json").read_text(encoding="utf-8"))
    if bundle_path.suffix.lower() == ".zip":
        with ZipFile(bundle_path, "r") as zf:
            return json.loads(zf.read("manifest.json").decode("utf-8"))
    return json.loads(bundle_path.read_text(encoding="utf-8"))


def cmd_import(args: argparse.Namespace) -> int:
    root = Path(args.root).resolve()
    pub_dir = root / "public"
    claims_dir = pub_dir / "claims"
    ledgers_dir = pub_dir / "ledgers"

    manifest = _load_bundle_manifest(Path(args.bundle).resolve())
    if manifest.get("schema") != BUNDLE_SCHEMA:
        print(f"ERROR: Unsupported bundle schema {manifest.get('schema')!r}", file=sys.stderr)
        return 1

    by_claim_id = {str(it["claim_id"]): it for it in (manifest.get("items") or []) if isinstance(it, dict)}
    raw_verdicts = json.loads(Path(args.verdicts).resolve().read_text(encoding="utf-8"))
    verdicts = raw_verdicts.get("verdicts") if isinstance(raw_verdicts, dict) else raw_verdicts
    if not isinstance(verdicts, list) or not verdicts:
        print("ERROR: Verdicts JSON must be a non-empty list of verdict objects.", file=sys.stderr)
        return 1

    content_fps, ev_fps = validate_claims.compute_all_fingerprints(
        root_dir=root,
        claims_dir=claims_dir,
        ledgers_dir=ledgers_dir,
        public_dir=pub_dir,
    )

    live_claims: dict[str, tuple[str, dict[str, Any]]] = {}
    for cf in sorted(claims_dir.glob("*.json")):
        cd = json.loads(cf.read_text(encoding="utf-8"))
        for clm in cd.get("claims") or []:
            if isinstance(clm, dict) and isinstance(clm.get("id"), str):
                live_claims[clm["id"]] = (cf.stem, clm)

    errors: list[str] = []
    staged: list[tuple[dict[str, Any], str]] = []
    policy_checks = []
    seen = set()

    for idx, v in enumerate(verdicts):
        if not isinstance(v, dict):
            errors.append(f"verdicts[{idx}]: Must be an object")
            continue
        cid = str(v.get("claim_id") or "").strip().upper()
        if cid in seen:
            errors.append(f"verdicts[{idx}]: duplicate verdict for {cid}")
            continue
        seen.add(cid)
        if cid not in by_claim_id:
            errors.append(f"verdicts[{idx}] ({cid}): Claim ID not present in exported bundle manifest")
            continue
        if cid not in live_claims:
            errors.append(f"verdicts[{idx}] ({cid}): Claim ID does not exist in public/claims/*.json")
            continue

        item = by_claim_id[cid]
        slug, live_clm = live_claims[cid]
        live_fp = content_fps[cid]
        live_ev = ev_fps[cid]

        if item.get("material_fingerprint_at_export") != live_fp:
            errors.append(
                f"verdicts[{idx}] ({cid}): Stale bundle — live content_fingerprint changed since export"
            )
            continue
        if validate_claims.canonical_json(item.get("evidence_fingerprints_at_export") or {}) != validate_claims.canonical_json(live_ev):
            errors.append(
                f"verdicts[{idx}] ({cid}): Stale bundle — upstream evidence_fingerprints changed since export"
            )
            continue

        model_ver = str(v.get("model_version") or "").strip()
        if not model_ver or "REPLACE_WITH" in model_ver:
            errors.append(f"verdicts[{idx}] ({cid}): Missing real model_version")
            continue
        fam = infer_model_family(model_ver)
        existing_fams = _non_stale_upholding_families(live_clm, live_fp, live_ev)
        if not args.allow_same_family and fam in existing_fams:
            errors.append(
                f"verdicts[{idx}] ({cid}): Model family {fam!r} ({model_ver!r}) matches existing upholding family {existing_fams}; "
                f"use a distinct model family or pass --allow-same-family"
            )
            continue

        rec = str(v.get("recommendation") or "").strip()
        if rec not in validate_claims.VALID_RECOMMENDATIONS:
            errors.append(f"verdicts[{idx}] ({cid}): Invalid recommendation {rec!r}")
            continue
        findings = str(v.get("findings") or "").strip()
        if not findings:
            errors.append(f"verdicts[{idx}] ({cid}): 'findings' must be a non-empty string")
            continue

        if item.get("review_snapshot") != record_claim_review.review_snapshot(live_clm, live_fp, live_ev):
            errors.append(f"verdicts[{idx}]: stale or missing review snapshot")
        if not all(str(v.get(k) or "").strip() for k in ("reviewer_id", "prompt_version")):
            errors.append(f"verdicts[{idx}]: supply reviewer and prompt version")
        policy_checks.append({"claim": live_clm, "review": {
            **v, "reviewer_kind": "independent_agent", "claim_revision": live_clm["revision"]}})
        staged.append((v, slug))

    for pair, issues in zip(policy_checks, validate_claims.review_policy_issues(policy_checks), strict=True):
        if issues:
            errors.append(f"{pair['claim']['id']}: {', '.join(issues)}")
    if errors:
        print(f"IMPORT_VALIDATION_FAILED with {len(errors)} error(s):", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    imported = 0
    for v, slug in staged:
        if args.dry_run:
            imported += 1
            continue

        cid = str(v["claim_id"]).strip().upper()
        rec = str(v.get("recommendation") or "").strip()

        cli_args = [
            "--root",
            str(root),
            "--slug",
            slug,
            "--id",
            cid,
            "--expected-snapshot", by_claim_id[cid]["review_snapshot"],
            "--prompt-version", v["prompt_version"],
            "--reviewer-kind",
            "independent_agent",
            "--reviewer",
            v["reviewer_id"].strip(),
            "--model-version",
            str(v["model_version"]).strip(),
            "--recommendation",
            rec,
            "--findings",
            str(v["findings"]).strip(),
        ]
        if v.get("review_date"):
            cli_args.extend(["--date", str(v["review_date"]).strip()])
        if "review_checks" in v:
            cli_args.extend(["--checks", json.dumps(v["review_checks"])])
        for sc in v.get("review_scopes") or []:
            cli_args.extend(["--scopes", str(sc).strip()])
        for iref in v.get("inspected_evidence_refs") or []:
            cli_args.extend(["--inspected-refs", str(iref).strip()])
        for obj in v.get("objections") or []:
            if str(obj).strip():
                cli_args.extend(["--objection", str(obj).strip()])

        rc = record_claim_review.main(cli_args)
        if rc != 0:
            return rc
        imported += 1

    mode_lbl = "DRY_RUN_VERIFIED" if args.dry_run else "IMPORTED_CROSS_FAMILY_VERDICTS"
    print(f"{mode_lbl} ({imported} verdict(s) processed).")
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        description="Export blind paleographic verification bundles and import cross-family verdicts."
    )
    sub = ap.add_subparsers(dest="subcommand", required=True)

    p_exp = sub.add_parser("export", help="Export a narrative-stripped paleography bundle")
    p_exp.add_argument("--root", type=Path, default=validate_claims.DEFAULT_ROOT, help="Repository root")
    p_exp.add_argument("--out", required=True, help="Output directory or .zip path")
    p_exp.add_argument("--slug", action="append", default=[], help="Filter by case slug(s)")
    p_exp.add_argument("--claim-id", action="append", default=[], help="Export specific CLM-* ID(s)")
    p_exp.add_argument("--max-year", type=int, default=1800, help="Pre-cutoff witness year threshold (default: 1800)")
    p_exp.add_argument(
        "--pre-cutoff-only",
        action="store_true",
        help="Exclude post-cutoff principal documentary hinges unless Early Modern glyphs appear",
    )
    p_exp.add_argument("--limit", type=int, default=0, help="Optional cap on exported claim items")
    p_exp.add_argument("--zip", action="store_true", help="Package output directly as a .zip archive")
    p_exp.add_argument("--copy-local-scans", action="store_true", help="Copy local public/scans/*.webp files when present")
    p_exp.add_argument("--public-origin", default=PUBLIC_ORIGIN_DEFAULT, help="Public site origin for R2 scan URLs")

    p_imp = sub.add_parser("import", help="Validate and import cross-family verdicts JSON")
    p_imp.add_argument("--root", type=Path, default=validate_claims.DEFAULT_ROOT, help="Repository root")
    p_imp.add_argument("--bundle", required=True, help="Path to exported bundle directory, manifest.json, or .zip")
    p_imp.add_argument("--verdicts", required=True, help="Path to completed verdicts.json")
    p_imp.add_argument("--allow-same-family", action="store_true", help="Permit importing verdicts from an existing model family")
    p_imp.add_argument("--dry-run", action="store_true", help="Validate without modifying claim ledgers on disk")

    return ap


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.subcommand == "export":
        return cmd_export(args)
    if args.subcommand == "import":
        return cmd_import(args)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
