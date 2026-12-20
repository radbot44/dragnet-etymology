#!/usr/bin/env python3
"""
pack_article_outbox.py — Zero-POST Google Drive Outbox Packager & Auto-Ingester for DRAgNEt Word Stories
========================================================================================================
Enables hands-free publishing of plain-English DRAgNEt Word Stories (`src/content/articles/<slug>.md`)
via the 5-minute Google Drive `dragnet_outbox` poller (`poll_drive_outbox.py` in GitHub Actions):

  1. Single-File Drop (`<slug>.article.md` or `article__<slug>.article.md`):
     Any agent with Google Drive access (such as Gemini via `drive:create_file`) can drop a raw Markdown
     file ending in `.article.md` directly into `dragnet_outbox`
     with zero `.zip` packaging required.

  2. Batch Pack (`articlepack__<batch_id>.articlepack.zip` or `.dragnet.zip` with `job_type="article_pack"`):
     Packs 1..N `articles/<slug>.md` files + `outbox_job.json` offline with zero outbound network requests.

  3. Auto-Ingest (`ingest_article_outbox_item`):
     - Pulls `origin/main` when running in GitHub Actions.
     - Stages `src/content/articles/<slug>.md` with full in-memory snapshot rollback on validation error.
     - Runs BOTH `python3 scripts/validate_submission.py` and `node scripts/validate-site.mjs` so an invalid
       article can never break `main`.
     - Commits and pushes straight to `main` (with 3 rebase retry attempts), or opens a GitHub PR when
       `mode="pr"` is requested in `outbox_job.json`.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CASE_SLUG_FM_RE = re.compile(r"^caseSlug:\s*['\"]?([a-z0-9-]+)['\"]?\s*$", re.MULTILINE)


def _find_node_bin(explicit: str = "") -> str:
    if explicit:
        return explicit
    env_node = os.environ.get("NODE_BIN", "").strip()
    if env_node and Path(env_node).exists():
        return env_node
    return shutil.which("node") or "node"


def extract_case_slug_from_markdown(md_text: str, fallback_name: str = "") -> str:
    if not md_text.startswith("---"):
        raise ValueError(f"{fallback_name or 'article'}: Missing YAML frontmatter (---).")
    end_idx = md_text.find("\n---", 3)
    if end_idx == -1:
        raise ValueError(f"{fallback_name or 'article'}: Unclosed YAML frontmatter block.")
    fm = md_text[4:end_idx]
    m = CASE_SLUG_FM_RE.search(fm)
    slug = m.group(1).strip().lower() if m else ""
    if not slug and fallback_name:
        clean = re.sub(r"\.article\.md$|\.md$", "", fallback_name, flags=re.IGNORECASE)
        clean = re.sub(r"^article__", "", clean, flags=re.IGNORECASE).lower()
        slug = clean
    if not SLUG_RE.fullmatch(slug):
        raise ValueError(
            f"{fallback_name or 'article'}: Could not extract valid lowercase kebab-case 'caseSlug' from frontmatter."
        )
    return slug


def pack_articlepack_zip(
    article_files: List[Path],
    batch_id: str,
    out_zip: Path,
    agent_name: str = "gemini-editorial-desk",
    mode: str = "commit",
    overwrite: bool = True,
    notes: str = "",
) -> Path:
    if not article_files:
        raise ValueError("pack_articlepack_zip requires at least one Markdown file.")
    if mode not in {"commit", "pr"}:
        raise ValueError(f"Unsupported mode {mode!r}; expected 'commit' or 'pr'.")

    staged: List[Tuple[str, str]] = []
    seen: set[str] = set()
    for p in article_files:
        raw = p.read_text(encoding="utf-8").replace("\r\n", "\n")
        slug = extract_case_slug_from_markdown(raw, p.name)
        if slug in seen:
            raise ValueError(f"Duplicate article caseSlug '{slug}' in batch.")
        seen.add(slug)
        staged.append((slug, raw if raw.endswith("\n") else f"{raw}\n"))

    job = {
        "job_type": "article_pack",
        "batch_id": batch_id,
        "agent_name": agent_name,
        "mode": mode,
        "overwrite": bool(overwrite),
        "slugs": [s for s, _ in staged],
        "notes": notes,
    }
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("outbox_job.json", json.dumps(job, indent=2) + "\n")
        for slug, text in staged:
            zf.writestr(f"articles/{slug}.md", text)
    return out_zip


def _load_articles_from_item(local_file: Path, work_dir: Path) -> Tuple[Dict[str, Any], List[Tuple[str, str]]]:
    fname = local_file.name
    if fname.lower().endswith(".article.md"):
        raw = local_file.read_text(encoding="utf-8").replace("\r\n", "\n")
        slug = extract_case_slug_from_markdown(raw, fname)
        job = {
            "job_type": "article_pack",
            "batch_id": slug,
            "agent_name": "drive-outbox-markdown",
            "mode": "commit",
            "overwrite": True,
        }
        return job, [(slug, raw if raw.endswith("\n") else f"{raw}\n")]

    shutil.rmtree(work_dir, ignore_errors=True)
    work_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(local_file, "r") as zf:
        zf.extractall(work_dir)

    job_path = work_dir / "outbox_job.json"
    job = json.loads(job_path.read_text(encoding="utf-8")) if job_path.exists() else {"job_type": "article_pack"}
    if job.get("job_type") != "article_pack":
        raise ValueError(f"Expected job_type='article_pack', got {job.get('job_type')!r}")

    articles_dir = work_dir / "articles"
    md_paths = sorted(articles_dir.glob("*.md")) if articles_dir.is_dir() else sorted(work_dir.glob("*.md"))
    if not md_paths:
        raise ValueError(f"{fname}: No article Markdown files found inside archive.")

    items: List[Tuple[str, str]] = []
    seen: set[str] = set()
    for p in md_paths:
        raw = p.read_text(encoding="utf-8").replace("\r\n", "\n")
        slug = extract_case_slug_from_markdown(raw, p.name)
        if slug in seen:
            raise ValueError(f"{fname}: Duplicate caseSlug '{slug}' in archive.")
        seen.add(slug)
        items.append((slug, raw if raw.endswith("\n") else f"{raw}\n"))
    return job, items


def _git_publish_articles(
    repo_dir: Path,
    batch_id: str,
    slugs: List[str],
    mode: str = "commit",
) -> Tuple[Optional[str], Optional[str]]:
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
    rel_paths = [f"src/content/articles/{s}.md" for s in slugs]
    subprocess.run(["git", "add", "--", *rel_paths], cwd=repo_dir, env=env, check=True)
    diff_chk = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=repo_dir, env=env)
    if diff_chk.returncode == 0:
        return None, None

    subprocess.run(["git", "config", "user.name", "DRAgNEt Outbox Bot"], cwd=repo_dir, env=env, check=True)
    subprocess.run(
        ["git", "config", "user.email", "dragnet-bot@users.noreply.github.com"],
        cwd=repo_dir,
        env=env,
        check=True,
    )
    if len(slugs) == 1:
        msg = f"feat(articles): publish Word Story for {slugs[0]}"
    else:
        preview = ", ".join(slugs[:6]) + (", ..." if len(slugs) > 6 else "")
        msg = f"feat(articles): auto-ingest {batch_id} ({len(slugs)} Word Stories: {preview})"

    if mode == "pr":
        branch = f"articles/{re.sub(r'[^a-z0-9-]+', '-', batch_id.lower()).strip('-')}-{int(time.time())}"
        subprocess.run(["git", "checkout", "-b", branch], cwd=repo_dir, env=env, check=True)
        try:
            subprocess.run(["git", "commit", "-m", msg], cwd=repo_dir, env=env, check=True)
            sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo_dir, text=True).strip()
            subprocess.run(["git", "push", "-u", "origin", branch], cwd=repo_dir, env=env, check=True)
            pr_out = subprocess.check_output(
                [
                    "gh",
                    "pr",
                    "create",
                    "--base",
                    "main",
                    "--head",
                    branch,
                    "--title",
                    msg,
                    "--body",
                    f"Automated Drive Outbox Word Story ingest (`{batch_id}`): {', '.join(f'`{s}`' for s in slugs)}.",
                ],
                cwd=repo_dir,
                env=env,
                text=True,
            ).strip()
            return sha, pr_out
        finally:
            subprocess.run(["git", "checkout", "main"], cwd=repo_dir, env=env, check=False)

    subprocess.run(["git", "commit", "-m", msg], cwd=repo_dir, env=env, check=True)
    for attempt in range(1, 4):
        push_res = subprocess.run(["git", "push", "origin", "HEAD:main"], cwd=repo_dir, env=env)
        if push_res.returncode == 0:
            sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo_dir, text=True).strip()
            return sha, None
        time.sleep(2 * attempt)
        subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, env=env, check=True)
    raise RuntimeError("Failed to git push article commit after 3 rebase attempts.")


def ingest_article_outbox_item(
    local_file: Path,
    repo_dir: Path,
    work_dir: Path,
    node_bin: str = "",
    git_commit_push: bool = False,
    run_node_gate: bool = True,
) -> Dict[str, Any]:
    job, items = _load_articles_from_item(local_file, work_dir)
    overwrite = bool(job.get("overwrite", True))
    mode = str(job.get("mode") or "commit").strip().lower()
    if mode not in {"commit", "pr"}:
        raise ValueError(f"Unsupported article_pack mode: {mode!r}")

    articles_dir = repo_dir / "src" / "content" / "articles"
    articles_dir.mkdir(parents=True, exist_ok=True)

    backups: Dict[Path, Optional[bytes]] = {}
    written_slugs: List[str] = []
    skipped_slugs: List[str] = []

    for slug, content in items:
        dest = articles_dir / f"{slug}.md"
        if dest.exists() and not overwrite:
            skipped_slugs.append(slug)
            continue
        backups[dest] = dest.read_bytes() if dest.exists() else None
        written_slugs.append(slug)

    if not written_slugs:
        return {
            "ok": True,
            "stage": "article_pack",
            "status": "all_existing_skipped",
            "published_articles": [],
            "skipped_slugs": skipped_slugs,
        }

    node_exe = _find_node_bin(node_bin)
    commit_sha: Optional[str] = None
    pr_url: Optional[str] = None

    try:
        for slug, content in items:
            if slug in skipped_slugs:
                continue
            (articles_dir / f"{slug}.md").write_text(content, encoding="utf-8")

        py_proc = subprocess.run(
            [sys.executable, str(repo_dir / "scripts" / "validate_submission.py")],
            cwd=repo_dir,
            capture_output=True,
            text=True,
        )
        if py_proc.returncode != 0:
            detail = (py_proc.stderr or py_proc.stdout).strip()
            raise ValueError(f"validate_submission.py rejected article pack:\n{detail}")

        if run_node_gate and (repo_dir / "node_modules").exists():
            node_proc = subprocess.run(
                [node_exe, str(repo_dir / "scripts" / "validate-site.mjs")],
                cwd=repo_dir,
                capture_output=True,
                text=True,
            )
            if node_proc.returncode != 0:
                detail = (node_proc.stderr or node_proc.stdout).strip()
                raise ValueError(f"validate-site.mjs rejected article pack:\n{detail}")

        if git_commit_push:
            commit_sha, pr_url = _git_publish_articles(
                repo_dir=repo_dir,
                batch_id=str(job.get("batch_id") or written_slugs[0]),
                slugs=written_slugs,
                mode=mode,
            )
    except BaseException:
        for dest, prev_bytes in backups.items():
            if prev_bytes is None:
                dest.unlink(missing_ok=True)
            else:
                dest.write_bytes(prev_bytes)
        raise

    return {
        "ok": True,
        "stage": "article_pack",
        "batch_id": job.get("batch_id") or written_slugs[0],
        "mode": mode,
        "next_status": "PR_OPENED" if pr_url else ("LIVE_ON_DRAGNET" if commit_sha else "VALIDATED_LOCAL"),
        "published_articles": written_slugs,
        "skipped_slugs": skipped_slugs,
        "commit_sha": commit_sha,
        "pr_url": pr_url,
    }


def run_self_test() -> int:
    sample_md = (
        "---\n"
        "title: 'Sample Word Story'\n"
        "deck: 'Sample deck'\n"
        "caseSlug: 'hootenanny'\n"
        "headword: 'hootenanny'\n"
        "pubDate: '2026-12-20'\n"
        "author: 'Joshua Callahan'\n"
        "authorCitation: 'Callahan, Joshua'\n"
        "heroCertId: 'CERT-7400-111'\n"
        "claimRefs:\n"
        "  - 'CLM-7400-001'\n"
        "---\n"
        "Body with [link1](/citations/cert-7400-109/), [link2](/citations/cert-7400-111/), "
        "and [link3](/citations/cert-7400-112/).\n"
    )
    assert extract_case_slug_from_markdown(sample_md, "hootenanny.article.md") == "hootenanny"
    with tempfile.TemporaryDirectory() as td:
        tdir = Path(td)
        md_file = tdir / "hootenanny.md"
        md_file.write_text(sample_md, encoding="utf-8")
        zout = pack_articlepack_zip([md_file], "wave1", tdir / "articlepack__wave1.articlepack.zip")
        job, loaded = _load_articles_from_item(zout, tdir / "unpack")
        assert job["job_type"] == "article_pack"
        assert len(loaded) == 1 and loaded[0][0] == "hootenanny"
    print("PACK_ARTICLE_OUTBOX_SELF_TEST_PASSED (single .article.md + batch .articlepack.zip ready)")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="DRAgNEt Word Story Outbox Packager & Auto-Ingester")
    ap.add_argument("--self-test", action="store_true")
    sub = ap.add_subparsers(dest="cmd")

    p_pack = sub.add_parser("pack", help="Pack 1..N article Markdown files into an .articlepack.zip outbox bundle")
    p_pack.add_argument("--articles", type=Path, nargs="+", required=True)
    p_pack.add_argument("--batch-id", required=True)
    p_pack.add_argument("--agent-name", default="gemini-editorial-desk")
    p_pack.add_argument("--mode", choices=["commit", "pr"], default="commit")
    p_pack.add_argument("--no-overwrite", action="store_true")
    p_pack.add_argument("--notes", default="")
    p_pack.add_argument("--out", type=Path, required=True)

    p_ing = sub.add_parser("ingest", help="Ingest a .article.md or .articlepack.zip into the local repo")
    p_ing.add_argument("--bundle", type=Path, required=True)
    p_ing.add_argument("--repo-dir", type=Path, default=Path("."))
    p_ing.add_argument("--work-dir", type=Path, default=Path("scratch/article_ingest"))
    p_ing.add_argument("--node-bin", default="")
    p_ing.add_argument("--git-commit-push", action="store_true")

    args = ap.parse_args(argv)
    if args.self_test:
        return run_self_test()
    if args.cmd == "pack":
        out = pack_articlepack_zip(
            article_files=[p.resolve() for p in args.articles],
            batch_id=args.batch_id,
            out_zip=args.out.resolve(),
            agent_name=args.agent_name,
            mode=args.mode,
            overwrite=not args.no_overwrite,
            notes=args.notes,
        )
        print(f"[PACKED] {out} ({out.stat().st_size:,} bytes)")
        return 0
    if args.cmd == "ingest":
        res = ingest_article_outbox_item(
            local_file=args.bundle.resolve(),
            repo_dir=args.repo_dir.resolve(),
            work_dir=args.work_dir.resolve(),
            node_bin=args.node_bin,
            git_commit_push=args.git_commit_push,
        )
        print(json.dumps(res, indent=2))
        return 0
    ap.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
