"""Shared offline source validation used before outbox writes and imports."""
import json
from pathlib import Path
import subprocess


def printed_date_verified(citation):
    value = citation.get("masthead_date_verified", False)
    if type(value) is not bool:
        raise ValueError(f"{citation.get('id')}: masthead_date_verified must be a JSON boolean")
    return value


def validate_changed_sources(previous, current):
    """Apply the intake rule to new or re-sourced records, including direct PRs."""
    def rows(doc):
        for group in doc.get("entries", [doc]):
            yield from group.get("citations", [])

    previous_by_id = {c["id"]: c for c in rows(previous)}
    fields = ("source_url", "page_and_column", "source_publication", "verbatim_quote",
              "publication_year", "sort_date", "date_display", "attested_form", "masthead_year",
              "record_type", "verification_level", "source_check")
    changed = []
    for c in rows(current):
        verified = printed_date_verified(c)
        before = previous_by_id.get(c["id"], {})
        if "source_check" in before and "source_check" not in c:
            raise ValueError(f"{c['id']}: cannot strip an existing source_check")
        if (not before or any(before.get(k) != c.get(k) for k in fields)
                or verified != before.get("masthead_date_verified", False)
                or (c.get("scan") or {}).get("hosted_path") != (before.get("scan") or {}).get("hosted_path")):
            changed.append(c)
    if changed:
        validate_sources(citations=changed)


def validate_sources(*, citations=None, artifacts=None, entries=None, required=True):
    payload = {"citations": citations, "entries": entries, "required": required}
    if artifacts is not None:
        payload["claims"] = artifacts.get("claims.json")
        payload["documents"] = {name: artifacts.get(name) for name in
                                ("case.md", "article.md", "monograph.md", "audit_report.md", "oed_slips.md")}
    result = subprocess.run(["node", str(Path(__file__).with_name("check-sources.mjs"))],
                            input=json.dumps(payload), capture_output=True, encoding="utf-8")
    if result.returncode:
        raise ValueError("Source verification failed:\n" + result.stderr.strip())
