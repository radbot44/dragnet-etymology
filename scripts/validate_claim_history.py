"""Check permanent claim IDs and append-only records against a publication baseline."""
import json
from pathlib import Path
import subprocess
import sys


def compare(old, new, path):
    current = {claim["id"]: claim for claim in new}
    errors = []
    decisions = []
    prior = {claim["id"]: claim for claim in old}
    for cid, claim in current.items():
        previous = prior.get(cid, {})
        history = previous.get("revision_history", [])
        revisions = claim.get("revision_history", [])
        if revisions[:len(history)] != history:
            errors.append(f"{path}: changed historical revisions for {cid}")
        if path.startswith("public/slips/packs/"):
            for revision in revisions[len(history):]:
                if not all(str(revision.get(k) or "").strip() for k in ("model_version", "prompt_version")):
                    errors.append(f"{path}: missing proposer model or prompt version for {cid}")
        for review in claim.get("reviews", [])[len(previous.get("reviews", [])):]:
            if review.get("reviewer_kind") != "human" and not str(review.get("prompt_version") or "").strip():
                errors.append(f"{path}: missing reviewer prompt version for {cid}")
            number = review.get("claim_revision")
            # A correction may already follow an objection in a single offline packet.
            # Only the current revision can acquire a new approval.
            if (isinstance(number, int) and 0 < number < claim.get("revision", 0)
                    and number <= len(revisions) and review.get("recommendation") != "uphold"
                    and review.get("objections") and review.get("material_fingerprint_at_review")
                    and review["material_fingerprint_at_review"] == revisions[number - 1].get("content_fingerprint")):
                continue
            if number != claim.get("revision") or (
                    not claim.get("content_fingerprint") or
                    review.get("material_fingerprint_at_review") != claim["content_fingerprint"]):
                errors.append(
                    f"{path}: new review must match the frozen current revision for {cid} "
                    f"(reviewed revision {number}, current {claim.get('revision')}, "
                    f"recommendation {review.get('recommendation')}). "
                    "Review the final revision from a fresh snapshot. Keep earlier objections bound "
                    "to their original revisions. Never copy approval fingerprints."
                )
            else:
                decisions.append({"claim": claim, "review": review})
    if decisions:
        from validate_claims import review_policy_issues
        results = review_policy_issues(decisions, checks_only=True)
        for pair, issues in zip(decisions, results, strict=True):
            errors.extend(f"{path}: {pair['claim']['id']}: {issue}" for issue in issues)
    for previous in old:
        cid = previous["id"]
        claim = current.get(cid)
        if claim is None:
            errors.append(f"{path}: removed permanent claim {cid}")
            continue
        reviews = previous.get("reviews", [])
        if reviews != claim.get("reviews", [])[:len(reviews)]:
            errors.append(f"{path}: changed historical reviews for {cid}")
        ranks = ("unreviewed", "agent_reviewed", "independently_agent_reviewed", "human_reviewed")
        prior_status = previous.get("review_status", "unreviewed")
        next_status = claim.get("review_status", "unreviewed")
        if prior_status in ranks and next_status in ranks and ranks.index(next_status) > ranks.index(prior_status):
            if len(claim.get("reviews", [])) == len(reviews):
                errors.append(f"{path}: promoted {cid} without appending a review")
        for field in ("supersedes", "superseded_by"):
            before = previous.get(field) or []
            after = claim.get(field) or []
            if isinstance(before, str):
                before = [before]
            if isinstance(after, str):
                after = [after]
            if not set(before).issubset(after):
                errors.append(f"{path}: removed {field} link for {cid}")
    return errors


def main(base):
    root = Path(__file__).resolve().parent.parent

    def git(*args):
        return subprocess.check_output(["git", *args], cwd=root).decode("utf-8")

    errors = []

    registry = "scripts/legacy-review-digests.json"
    if git("ls-tree", "--name-only", base, "--", registry).strip():
        frozen = json.loads(git("show", f"{base}:{registry}"))
        current = json.loads((root / registry).read_bytes()) if (root / registry).exists() else {}
        if any(frozen.get(k) != v for k, v in current.items()):
            errors.append("Cannot add or replace historical review exceptions")

    def extract_claims(doc):
        if isinstance(doc.get("entries"), list):
            return [c for e in doc["entries"] if isinstance(e, dict) for c in (e.get("claims") or [])]
        return doc.get("claims", [])

    for path in git("diff", "--no-renames", "--name-only", base, "--", "public/claims", "public/slips/packs", "public/ledgers").splitlines():
        if not path.endswith(".json"):
            continue
        old = {}
        if git("ls-tree", "--name-only", base, "--", path).strip():
            old = json.loads(git("show", f"{base}:{path}"))
        file = root / path
        new = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
        if not path.startswith("public/claims/"):
            from source_checks import validate_changed_sources
            try:
                validate_changed_sources(old, new)
            except ValueError as exc:
                errors.append(f"{path}: {exc}")
        if not path.startswith("public/ledgers/"):
            errors.extend(compare(extract_claims(old), extract_claims(new), path))
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main(sys.argv[1])
