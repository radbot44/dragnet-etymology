"""Isolate reviewed copy from research jobs and publish a draft PR only."""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory


def _run(root: Path, *args: str) -> str:
    result = subprocess.run(args, cwd=root, capture_output=True, encoding="utf-8")
    if result.returncode:
        raise ValueError((result.stderr or result.stdout or f"{args[0]} failed").strip()[:1400])
    return result.stdout.strip()


def ingest_editorial(packet: Path, repo: Path, *, publisher=None) -> dict:
    if not re.fullmatch(r"editorial__[a-z0-9][a-z0-9-]{0,47}\.outbox\.json", packet.name):
        raise ValueError("Invalid editorial packet name")
    packet = packet.resolve()
    script = "scripts/editorial.mjs"
    if publisher is None:
        result = json.loads(_run(repo, "node", script, "check", str(packet)))
        return {**result, "ok": True, "status": "VALIDATED_LOCAL"}

    # Do not change the poller's branch or index, even on a failed validation,
    # push or PR creation. A retried delivery reuses the exact staged commit.
    with TemporaryDirectory() as tmp:
        tree = Path(tmp) / "checkout"
        _run(repo, "git", "fetch", "origin", "main")
        _run(repo, "git", "worktree", "add", "--detach", str(tree), "FETCH_HEAD")
        try:
            result = json.loads(_run(tree, "node", script, "stage", str(packet)))
            if result["exists"]:
                return {**result, "ok": True, "status": "ALREADY_MERGED"}
            # Use the dependencies installed by the outbox workflow.
            (tree / "node_modules").symlink_to(repo.resolve() / "node_modules", target_is_directory=True)
            _run(tree, "node", "scripts/validate-site.mjs")
            commit = _push_branch(tree, result)
            receipt = publisher.call_tool(f"open_{result['kind']}_editorial_pull_request", {
                "batch": result["batch"], "commit": commit, "flags": result["flags"],
            }, "editorial_pr")
            if not receipt.get("pr_url"):
                raise ValueError("No editorial draft PR receipt")
            return {**result, "ok": True, **receipt}
        finally:
            _run(repo, "git", "worktree", "remove", "--force", str(tree))


def _push_branch(tree: Path, result: dict) -> str:
    batch, dest = result["batch"], result["destination"]
    kind = result.get("kind", "citation")
    branch = f"codex/{kind}-editorial-{batch}"
    title = f"Review {kind} copy for {batch}"
    remote = _run(tree, "git", "ls-remote", "--heads", "origin", f"refs/heads/{branch}")
    if remote:
        _run(tree, "git", "fetch", "origin", f"refs/heads/{branch}")
        paths = _run(tree, "git", "diff", "--name-only", "HEAD...FETCH_HEAD")
        blob = _run(tree, "git", "rev-parse", f"FETCH_HEAD:{dest}")
        if paths != dest or blob != _run(tree, "git", "hash-object", dest):
            raise ValueError(f"Conflicting existing editorial branch {branch}")
    else:
        _run(tree, "git", "add", "--", dest)
        _run(tree, "git", "-c", "user.name=DRAgNEt Outbox Bot",
             "-c", "user.email=dragnet-bot@users.noreply.github.com", "commit", "-m", title, "--", dest)
        _run(tree, "git", "push", "origin", f"HEAD:refs/heads/{branch}")

    return _run(tree, "git", "rev-parse", "FETCH_HEAD" if remote else "HEAD")
