"""Import checked implementation packets into a new, detached worktree only."""
import datetime
import json
from pathlib import Path
import subprocess
import sys

from add_case import resync_existing_claim_ledgers_after_citation_change
from implement_word import apply, encode, packet, read, require, source_paths, sources

ROOT = Path(__file__).resolve().parents[1]


def collect(queues, inbox):
    owners = {}
    for path in queues.glob("gemini-*.json"):
        queue = read(path)
        require(path.stem == queue["team"], "Wrong queue name")
        for word in queue["words"]:
            slug = word["slug"]
            require(slug not in owners, "Overlapping assignment " + slug)
            owners[slug] = (queue, word)
    seen = set()
    for path in sorted(inbox.rglob("*.implementation.json")):
        result = read(path)
        slug = result["slug"]
        require(slug in owners and slug not in seen and path.name == slug + ".implementation.json",
                "Unknown, misnamed or duplicate return " + slug)
        seen.add(slug)
        queue, word = owners[slug]
        edits = result["edits"]
        require(result == packet(queue, word, edits), "Wrong queue, revision or report " + slug)
        yield word, edits, path.parent


def prepare(root, word, edits, folder):
    data = sources(word, root)
    original = {k: encode(v) for k, v in data.items()}
    writes = apply(word, data, edits, folder)
    for key, path in source_paths(word["slug"]).items():
        if encode(data[key]) == original[key]:
            continue
        if key in ("citation", "claim"):
            data[key]["updated_at"] = datetime.date.today().isoformat()
            text = json.dumps(data[key], ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        else:
            text = data[key]
        writes[path] = text.encode()
    return writes


def stage(queues, inbox, dest):
    require(not dest.exists(), "Use a new worktree path")
    returns = list(collect(queues, inbox))
    require(returns, "No implementation packets")
    # Preflight the entire batch before creating any working files.
    writes = {}
    exceptions = 0
    for word, edits, folder in returns:
        changes = prepare(ROOT, word, edits, folder)
        require(not writes.keys() & changes.keys(), "Overlapping changes")
        writes.update(changes)
        for target, op in edits.items():
            if "exception" in op:
                exceptions += 1
                print(word["slug"], target, op["exception"])
    print(len(returns), "word returns,", exceptions, "exceptions,", len(writes), "changed files")
    if not writes:
        return
    subprocess.run(["git", "worktree", "add", "--detach", str(dest), "HEAD"], cwd=ROOT, check=True)
    for word, _, _ in returns:
        sources(word, dest)
    for name, raw in writes.items():
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    resync_existing_claim_ledgers_after_citation_change(
        dest, revision_summary="Applied word corrections and synchronized affected evidence.")
    for cmd in ([sys.executable, "scripts/validate_submission.py"], ["node", "scripts/validate-site.mjs"]):
        subprocess.run(cmd, cwd=dest, check=True)
    print("Validated detached worktree", dest)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: stage_implementations.py QUEUE_DIR RETURNS_DIR NEW_WORKTREE")
    stage(*(Path(name).resolve() for name in sys.argv[1:]))
