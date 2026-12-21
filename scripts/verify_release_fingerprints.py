"""Recompute claim fingerprints using only the locally built release archive."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from validate_claims import compute_all_fingerprints


def verify(archive):
    with TemporaryDirectory() as tmp, ZipFile(archive) as bundle:
        bundle.extractall(tmp)
        public = Path(tmp) / Path(archive).stem
        fingerprints, evidence = compute_all_fingerprints(public_dir=public)
        provenance = json.loads((public / "provenance/review-provenance.json").read_text(encoding="utf-8"))
        stale = {
            (claim["id"], review["review_id"]): review["is_stale"]
            for claim in provenance["claims"] for review in claim["reviews"]
        }
        all_packaged_claims = [
            claim
            for ledger in (public / "claims").glob("*.json")
            for claim in json.loads(ledger.read_text(encoding="utf-8"))["claims"]
        ]
        if (public / "slips" / "packs").exists():
            for pack in (public / "slips" / "packs").glob("pack-*.json"):
                for entry in json.loads(pack.read_text(encoding="utf-8")).get("entries", []):
                    if entry.get("status") == "published_slip":
                        all_packaged_claims.extend(entry.get("claims", []))
        for claim in all_packaged_claims:
            cid = claim["id"]
            if fingerprints[cid] != claim["content_fingerprint"]:
                raise ValueError(f"{cid}: release content fingerprint mismatch")
            for review in claim["reviews"]:
                is_stale = (
                    review["claim_revision"] != claim["revision"]
                    or review["material_fingerprint_at_review"] != fingerprints[cid]
                    or review["evidence_fingerprints_at_review"] != evidence[cid]
                )
                if is_stale != stale[(cid, review["review_id"])]:
                    raise ValueError(f"{cid}: review provenance differs from packaged evidence")
        if not fingerprints:
            raise ValueError("Empty release claim corpus")


if __name__ == "__main__":
    verify(sys.argv[1])
