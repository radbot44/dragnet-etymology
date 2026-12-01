"""Check permanent claim IDs and append-only records against a publication baseline."""
import json
from pathlib import Path
import subprocess
import sys


def compare(old, new, path):
    current = {claim["id"]: claim for claim in new}
    errors = []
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
    for path in git("diff", "--no-renames", "--name-only", base, "--", "public/claims").splitlines():
        if not path.endswith(".json"):
            continue
        if not git("ls-tree", "--name-only", base, "--", path).strip():
            continue
        old = json.loads(git("show", f"{base}:{path}"))["claims"]
        file = root / path
        new = json.loads(file.read_text(encoding="utf-8"))["claims"] if file.exists() else []
        errors.extend(compare(old, new, path))
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main(sys.argv[1])
