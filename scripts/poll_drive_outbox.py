#!/usr/bin/env python3
"""GitHub Actions Google Drive Outbox Poller for DRAgNEt (v2.1 — Zero SA Quota).

Lists `.outbox.json` claim tickets and `.dragnet.zip` Pass 1 / Pass 2 bundles inside
the `dragnet_outbox` Google Drive folder, validates claim ledgers against the local
repository checkout, syncs scans and citations to the Cloudflare Worker MCP hub,
and moves each user-owned Drive file into `processed/` (or `failed/` on error) while
stamping the JSON receipt onto the file's Drive `description` metadata (never calling
`drive.files().create()`, which fails on personal Drive folders because Google Cloud
Service Accounts have zero personal storage quota).
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_OUTBOX_ID = "1jjJ8jqxP1F6wseJEugu1d0Zzd1ncEark"
DEFAULT_PROCESSED_ID = "1VmhJOErzu56fcTmgQkHW82OqDfvs1OXr"
DEFAULT_FAILED_ID = "1k33COMGArsUF7o6XOHU0t2t6jAFY1Qo4"
DEFAULT_MCP_URL = "https://dragnet.tch.one/mcp"
DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]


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

    def _sub(val: str) -> str:
        return (
            val.replace(f"CERT-{old_block}-", f"CERT-{new_block}-")
            .replace(f"cert-{old_block}-", f"cert-{new_block}-")
            .replace(f"RUN-{old_block}-", f"RUN-{new_block}-")
        )

    remapped_cits = json.loads(_sub(json.dumps(citations, ensure_ascii=False)))
    rename_dir.mkdir(parents=True, exist_ok=True)
    remapped_scans: Dict[str, Path] = {}
    for cid, p in scans_map.items():
        ncid = _sub(cid)
        dst = rename_dir / f"{ncid}.webp"
        shutil.copy2(p, dst)
        remapped_scans[ncid] = dst

    remapped_texts = {k: (_sub(v) if isinstance(v, str) else v) for k, v in texts.items()}
    return remapped_cits, remapped_scans, remapped_texts


class McpBatchClient:
    def __init__(self, mcp_url: str, api_key: str) -> None:
        import requests

        self.mcp_url = mcp_url
        self.session = requests.Session()
        self.session.headers.update({
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "DRAgNEt-GitHub-Actions-Outbox-Ingester/2.1",
            "Authorization": f"Bearer {api_key}",
        })

    def _unwrap(self, item: Dict[str, Any]) -> Dict[str, Any]:
        if item.get("error"):
            raise RuntimeError(f"MCP JSON-RPC error: {item['error']}")
        res = item.get("result") or {}
        content = res.get("content") or []
        txt = content[0].get("text", "{}") if content else "{}"
        if res.get("isError"):
            raise RuntimeError(f"MCP tool error: {txt}")
        return json.loads(txt)

    def call_tool(self, name: str, arguments: Dict[str, Any], req_id: str = "1") -> Dict[str, Any]:
        resp = self.session.post(
            self.mcp_url,
            json={"jsonrpc": "2.0", "id": req_id, "method": "tools/call", "params": {"name": name, "arguments": arguments}},
            timeout=180,
        )
        resp.raise_for_status()
        return self._unwrap(resp.json())

    def upload_scans_chunked(
        self,
        case_slug: str,
        citations_by_id: Dict[str, Dict[str, Any]],
        scans_map: Dict[str, Path],
        chunk_size: int = 15,
    ) -> int:
        items = sorted(scans_map.items())
        uploaded = 0
        for offset in range(0, len(items), chunk_size):
            chunk = items[offset:offset + chunk_size]
            batch = []
            for idx, (cid, wp) in enumerate(chunk, start=1):
                cit = citations_by_id.get(cid, {})
                yr = int(cit.get("publication_year", cit.get("year", 1900)))
                b64 = base64.b64encode(wp.read_bytes()).decode("ascii")
                batch.append({
                    "jsonrpc": "2.0",
                    "id": f"up_{offset + idx}_{cid}",
                    "method": "tools/call",
                    "params": {
                        "name": "upload_proof_scan",
                        "arguments": {
                            "case_slug": case_slug,
                            "cert_id": cid,
                            "publication_year": yr,
                            "image_base64": b64,
                        },
                    },
                })
            resp = self.session.post(self.mcp_url, json=batch, timeout=180)
            resp.raise_for_status()
            data = resp.json()
            for item in data:
                self._unwrap(item)
                uploaded += 1
        return uploaded


def process_local_bundle(
    local_file: Path,
    mcp: McpBatchClient,
    repo_dir: Optional[Path],
    work_dir: Path,
) -> Dict[str, Any]:
    if local_file.name.endswith(".outbox.json"):
        job = json.loads(local_file.read_text(encoding="utf-8"))
        jtype = job.get("job_type")
        if jtype == "claim_pass1":
            tid = str(job["target_id"]).upper()
            agent = str(job.get("agent_name") or "gemini-scheduled-proposer")
            brief = mcp.call_tool("get_target_brief", {"slug_or_id": tid}, "chk")
            if str((brief.get("target") or {}).get("status")) == "CLAIMING_DISCOVERY":
                return {"ok": True, "status": "already_claimed", "target_id": tid}
            res = mcp.call_tool("claim_next_target", {"target_id": tid, "agent_name": agent}, "clm")
            return {"ok": True, "claimed": res.get("claimed_run")}
        if jtype == "lock_pass2":
            rid = str(job["run_id"])
            agent = str(job.get("agent_name") or "gemini-scheduled-redteam")
            res = mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": rid, "next_status": "AUDITING_REDTEAM", "agent_name": agent},
                "lck",
            )
            return {"ok": True, "locked": res}
        raise ValueError(f"Unsupported JSON ticket job_type: {jtype}")

    with zipfile.ZipFile(local_file, "r") as zf:
        zf.extractall(work_dir)

    job = json.loads((work_dir / "outbox_job.json").read_text(encoding="utf-8"))
    stage = str(job["job_type"])
    target_id = str(job["target_id"]).upper()
    case_slug = str(job["case_slug"])
    agent_name = str(job["agent_name"])
    role = str(job.get("role") or ("proposer" if stage == "pass1" else "redteam"))
    citations = json.loads((work_dir / "citations.json").read_text(encoding="utf-8"))
    scans_dir = work_dir / "scans"
    scans_map = {p.stem: p for p in sorted(scans_dir.glob("*.webp"))} if scans_dir.exists() else {}

    def _read_opt(name: str) -> Optional[str]:
        p = work_dir / name
        return p.read_text(encoding="utf-8") if p.exists() else None

    texts: Dict[str, Optional[str]] = {
        "dossier.md": _read_opt("dossier.md"),
        "case.md": _read_opt("case.md"),
        "monograph.md": _read_opt("monograph.md"),
        "audit_report.md": _read_opt("audit_report.md"),
        "oed_slips.md": _read_opt("oed_slips.md"),
        "claims.json": _read_opt("claims.json"),
        "prior_art_baselines.json": _read_opt("prior_art_baselines.json"),
        "corpus_search_summary.json": _read_opt("corpus_search_summary.json"),
    }

    if repo_dir and texts["claims.json"]:
        claims_parsed = json.loads(texts["claims.json"])
        claims_tmp_dir = work_dir / "claims_val"
        ledgers_tmp_dir = work_dir / "ledgers_val"
        cases_tmp_dir = work_dir / "cases_val"
        claims_tmp_dir.mkdir(parents=True, exist_ok=True)
        ledgers_tmp_dir.mkdir(parents=True, exist_ok=True)
        cases_tmp_dir.mkdir(parents=True, exist_ok=True)

        claims_tmp = claims_tmp_dir / f"{case_slug}.json"
        claims_tmp.write_text(texts["claims.json"], encoding="utf-8")

        first_headword = (
            str(citations[0].get("headword") or claims_parsed.get("headword") or case_slug)
            if citations
            else str(claims_parsed.get("headword") or case_slug)
        )
        case_num = str(
            claims_parsed.get("case_number")
            or (f"Case {job['provisional_block']}" if job.get("provisional_block") else "")
        )
        (ledgers_tmp_dir / f"{case_slug}.json").write_text(
            json.dumps(
                {
                    "schema_version": "3.0",
                    "ledger_id": case_slug,
                    "case_number": case_num,
                    "target_id": target_id,
                    "headword": first_headword,
                    "citations": citations,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        if texts["case.md"]:
            (cases_tmp_dir / f"{case_slug}.md").write_text(texts["case.md"], encoding="utf-8")

        proc = subprocess.run(
            [
                sys.executable,
                str(repo_dir / "scripts" / "validate_claims.py"),
                "--root",
                str(repo_dir),
                "--claims-dir",
                str(claims_tmp_dir),
                "--ledgers-dir",
                str(ledgers_tmp_dir),
                "--cases-dir",
                str(cases_tmp_dir),
                "--file",
                str(claims_tmp),
            ],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"validate_claims.py failed:\n{proc.stdout}\n{proc.stderr}")

    brief = mcp.call_tool("get_target_brief", {"slug_or_id": target_id}, "brief")
    t_status = str((brief.get("target") or {}).get("status") or "")
    latest_run = brief.get("latest_run") or {}
    run_id = str(job.get("run_id") or latest_run.get("run_id") or "")
    auth_block: Optional[int] = int(latest_run["block_number"]) if latest_run.get("block_number") else None

    if stage == "pass1":
        if t_status == "QUEUED":
            claimed = mcp.call_tool("claim_next_target", {"target_id": target_id, "agent_name": agent_name}, "claim")
            c_run = claimed["claimed_run"]
            run_id = str(c_run["run_id"])
            auth_block = int(c_run["block_number"])
        elif t_status == "NEEDS_PHASE_2" and job.get("resume_phase2"):
            resumed = mcp.call_tool(
                "resume_phase2_run",
                {"run_id_or_slug": run_id or target_id, "agent_name": agent_name},
                "resume",
            )
            r_run = resumed["resumed_run"]
            run_id = str(r_run["run_id"])
            auth_block = int(r_run["block_number"])
        elif t_status == "CLAIMING_DISCOVERY":
            run_id = str(latest_run["run_id"])
            auth_block = int(latest_run["block_number"])
        else:
            raise RuntimeError(f"Target {target_id} status is '{t_status}', cannot ingest Pass 1.")

        prov_block = job.get("provisional_block")
        if prov_block is not None and auth_block is not None and int(prov_block) != auth_block:
            citations, scans_map, texts = remap_block_prefix(
                int(prov_block), auth_block, citations, scans_map, texts, work_dir / "remapped"
            )
    elif stage == "pass2":
        if not run_id:
            raise ValueError("Pass 2 bundle missing run_id.")
        r_status = str(latest_run.get("status") or "")
        if r_status == "AWAITING_AUDIT":
            mcp.call_tool(
                "save_run_artifacts_and_advance",
                {"run_id": run_id, "next_status": "AUDITING_REDTEAM", "agent_name": agent_name},
                "lock_rt",
            )
        elif r_status != "AUDITING_REDTEAM":
            raise RuntimeError(f"Run {run_id} status is '{r_status}', expected AWAITING_AUDIT or AUDITING_REDTEAM.")

    by_id = {str(c["id"]): c for c in citations}
    uploaded_count = mcp.upload_scans_chunked(case_slug, by_id, scans_map, chunk_size=15)

    mcp.call_tool(
        "upsert_citations",
        {
            "target_id": target_id,
            "run_id": run_id,
            "agent_name": agent_name,
            "role": role,
            "citations": citations,
        },
        "upsert",
    )

    next_status = str(job.get("next_status") or ("AWAITING_AUDIT" if stage == "pass1" else "STAGE_B_PACK_READY"))
    adv_args: Dict[str, Any] = {"run_id": run_id, "next_status": next_status, "agent_name": agent_name}
    if texts["dossier.md"]:
        adv_args["dossier_markdown"] = texts["dossier.md"]
    if texts["case.md"]:
        adv_args["case_markdown"] = texts["case.md"]
    if texts["monograph.md"]:
        adv_args["monograph_markdown"] = texts["monograph.md"]
    if texts["audit_report.md"]:
        adv_args["audit_report_markdown"] = texts["audit_report.md"]
    if texts["oed_slips.md"]:
        adv_args["oed_slips_markdown"] = texts["oed_slips.md"]
    if texts["claims.json"]:
        adv_args["claims_json"] = json.loads(texts["claims.json"])
    if texts["prior_art_baselines.json"]:
        adv_args["prior_art_baselines"] = json.loads(texts["prior_art_baselines.json"])
    if texts["corpus_search_summary.json"]:
        adv_args["corpus_search_summary"] = json.loads(texts["corpus_search_summary.json"])
    if job.get("best_verified_year") is not None:
        adv_args["best_verified_year"] = int(job["best_verified_year"])
    if job.get("notes"):
        adv_args["notes"] = job["notes"]

    adv_res = mcp.call_tool("save_run_artifacts_and_advance", adv_args, "advance")
    pr_res = None
    if job.get("open_draft_pr") and next_status == "STAGE_B_PACK_READY":
        pr_res = mcp.call_tool("open_case_pull_request", {"run_id": run_id, "agent_name": agent_name, "draft": True}, "pr")

    return {
        "ok": True,
        "stage": stage,
        "run_id": run_id,
        "next_status": next_status,
        "uploaded_scans": uploaded_count,
        "citation_count": len(citations),
        "advance": adv_res,
        "pull_request": pr_res,
    }


def build_drive_service(sa_json_raw: str):
    from google.oauth2 import service_account
    from googleapiclient.discovery import build

    info = json.loads(sa_json_raw)
    creds = service_account.Credentials.from_service_account_info(info, scopes=DRIVE_SCOPES)
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def move_and_stamp_drive_file(
    drive,
    file_id: str,
    new_parent: str,
    metadata_note: Dict[str, Any],
) -> None:
    """Move a user-owned Drive file to `new_parent` and store the JSON receipt/error
    on its `description` field without calling `drive.files().create()` (which fails
    under Google's zero-quota Service Account policy on personal My Drive folders).
    """
    cur = drive.files().get(fileId=file_id, fields="id, parents").execute()
    cur_parents = [p for p in (cur.get("parents") or []) if p != new_parent]
    desc = json.dumps(metadata_note, ensure_ascii=False)[:1500]

    update_kwargs: Dict[str, Any] = {
        "fileId": file_id,
        "body": {"description": desc},
        "fields": "id, parents",
    }
    if new_parent not in (cur.get("parents") or []):
        update_kwargs["addParents"] = new_parent
    if cur_parents:
        update_kwargs["removeParents"] = ",".join(cur_parents)

    drive.files().update(**update_kwargs).execute()


def append_step_summary(line: str) -> None:
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
    if summary_path:
        try:
            with Path(summary_path).open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            pass


def download_drive_file(drive, file_id: str, dest: Path) -> None:
    from googleapiclient.http import MediaIoBaseDownload

    req = drive.files().get_media(fileId=file_id)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as fh:
        downloader = MediaIoBaseDownload(fh, req)
        done = False
        while not done:
            _, done = downloader.next_chunk()


def main() -> int:
    ap = argparse.ArgumentParser(description="Poll Google Drive dragnet_outbox and ingest into MCP")
    ap.add_argument("--max-jobs", type=int, default=10)
    ap.add_argument("--repo-dir", default=".")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()

    if args.self_test:
        cits, scans, txts = remap_block_prefix(
            6300,
            6400,
            [{"id": "CERT-6300-101", "slug": "cert-6300-101"}],
            {},
            {"case.md": "CERT-6300-101"},
            Path("scratch/test_poller_remap"),
        )
        shutil.rmtree("scratch/test_poller_remap", ignore_errors=True)
        assert cits[0]["id"] == "CERT-6400-101" and txts["case.md"] == "CERT-6400-101"
        print("POLLER_V2_1_SELF_TEST_PASSED (zero files().create() calls)")
        return 0

    sa_raw = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
    mcp_key = os.environ.get("DRAGNET_MCP_KEY", "").strip()
    if not sa_raw or not mcp_key:
        print("Skipping poll: GOOGLE_SERVICE_ACCOUNT_JSON or DRAGNET_MCP_KEY is not configured yet.")
        return 0

    outbox_id = os.environ.get("DRAGNET_OUTBOX_FOLDER_ID", DEFAULT_OUTBOX_ID)
    processed_id = os.environ.get("DRAGNET_PROCESSED_FOLDER_ID", DEFAULT_PROCESSED_ID)
    failed_id = os.environ.get("DRAGNET_FAILED_FOLDER_ID", DEFAULT_FAILED_ID)
    mcp_url = os.environ.get("DRAGNET_MCP_URL", DEFAULT_MCP_URL)

    drive = build_drive_service(sa_raw)
    query = (
        f"'{outbox_id}' in parents and trashed = false and "
        f"mimeType != 'application/vnd.google-apps.folder'"
    )
    resp = drive.files().list(
        q=query,
        orderBy="createdTime asc",
        pageSize=25,
        fields="files(id, name, createdTime, size)",
    ).execute()
    candidates = [
        f for f in resp.get("files", [])
        if str(f.get("name", "")).endswith((".dragnet.zip", ".outbox.json"))
    ]

    if not candidates:
        print("Outbox empty (0 pending .dragnet.zip or .outbox.json items).")
        return 0

    mcp = McpBatchClient(mcp_url, mcp_key)
    repo_dir = Path(args.repo_dir).resolve()
    failures = 0
    append_step_summary("### DRAgNEt Google Drive Outbox Ingest Summary\n")

    for item in candidates[: args.max_jobs]:
        fid = item["id"]
        fname = item["name"]
        stage_dir = Path("scratch/poller_job") / fid
        shutil.rmtree(stage_dir, ignore_errors=True)
        stage_dir.mkdir(parents=True, exist_ok=True)
        local_path = stage_dir / fname
        ingested_ok = False
        result: Dict[str, Any] = {}
        try:
            print(f"Downloading outbox item {fname} ({fid})...")
            download_drive_file(drive, fid, local_path)
            result = process_local_bundle(local_path, mcp, repo_dir, stage_dir / "unpack")
            ingested_ok = True
            move_and_stamp_drive_file(drive, fid, processed_id, result)
            print(f"Processed {fname}: {json.dumps(result)}")
            append_step_summary(f"- **PROCESSED** `{fname}` -> `{result.get('run_id') or result.get('status')}` (`{result.get('next_status', 'claimed')}`)")
        except Exception as exc:
            err_msg = str(exc)
            if ingested_ok:
                # MCP ingestion already succeeded; do NOT count a Drive metadata hiccup as a failed bundle or move to failed/
                print(f"WARNING: {fname} synced to MCP ({json.dumps(result)}), but Drive move/stamp returned: {err_msg}", file=sys.stderr)
                append_step_summary(f"- **SYNCED (Drive move warning)** `{fname}`: {err_msg}")
            else:
                failures += 1
                print(f"ERROR processing {fname}: {err_msg}", file=sys.stderr)
                append_step_summary(f"- **FAILED** `{fname}`: `{err_msg[:300]}`")
                try:
                    move_and_stamp_drive_file(drive, fid, failed_id, {"ok": False, "file": fname, "error": err_msg})
                except Exception as move_err:
                    print(f"Failed to quarantine {fname}: {move_err}", file=sys.stderr)
        finally:
            shutil.rmtree(stage_dir, ignore_errors=True)

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())