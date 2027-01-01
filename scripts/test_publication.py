"""Regression checks for Gemini outbox uploads and publication comparisons."""
import hashlib
import importlib
import shutil
import subprocess
import sys
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import unittest
from unittest.mock import Mock, patch

from poll_drive_outbox import normalize_citation_for_worker, McpBatchClient, configured_folder, process_local_bundle
from validate_claim_history import compare


class PublicationTests(unittest.TestCase):
    def test_date_verification_is_never_coerced(self):
        packer = importlib.import_module("10_dragnet_batch_sync")
        for normalize in [packer.normalize_citation_for_astro, normalize_citation_for_worker]:
            for bad in ["false", "true", "0", 0, 1, None, [], {}]:
                with self.subTest(value=bad, normalizer=normalize.__name__):
                    with self.assertRaisesRegex(ValueError, "JSON boolean"):
                        normalize({"masthead_date_verified": bad}, "redteam")
            for value in [True, False]:
                c = normalize({"masthead_date_verified": value}, "redteam")
                self.assertIs(c["masthead_date_verified"], value)


    def test_source_checks_apply_to_new_and_changed_records_without_backfill(self):
        from source_checks import validate_changed_sources
        c = {"id": "CERT-9100-001", "record_type": "attestation", "verification_level": "agent_verified",
             "source_url": "https://example.org/1888", "masthead_date_verified": True}
        legacy = {"citations": [c]}
        validate_changed_sources(legacy, legacy)
        for changed in [{"citations": [dict(c, source_url="https://example.org/1889")]},
                        {"entries": [{"citations": [dict(c, id="CERT-9100-002")]}]}]:
            with self.assertRaisesRegex(ValueError, "supply source_check"):
                validate_changed_sources(legacy, changed)
        with self.assertRaisesRegex(ValueError, "cannot strip"):
            validate_changed_sources({"citations": [dict(c, source_check={})]}, legacy)

    def test_scheduled_folder_selection_and_standalone_lookup(self):
        drive = Mock()
        with patch.dict("os.environ", {"DRAGNET_PROCESSED_FOLDER_ID": "configured"}):
            self.assertEqual(configured_folder(drive, "DRAGNET_PROCESSED_FOLDER_ID", "processed"), "configured")
            drive.files.assert_not_called()
        listing = drive.files.return_value.list
        listing.return_value.execute.return_value = {"files": [{"id": "destination"}]}
        with patch.dict("os.environ", {}, clear=True):
            self.assertEqual(configured_folder(drive, "DRAGNET_PROCESSED_FOLDER_ID", "processed", "parent"), "destination")
            self.assertIn("'parent' in parents", listing.call_args.kwargs["q"])
            listing.return_value.execute.return_value = {"files": [{"id": "one"}, {"id": "two"}]}
            with self.assertRaises(ValueError):
                configured_folder(drive, "DRAGNET_PROCESSED_FOLDER_ID", "processed", "parent")

    def test_portable_claim_and_citation_kits_match_checkout(self):
        from prepare_editorial_kit import prepare_kit
        from poll_drive_outbox import parse_outbox_filename_meta
        root = Path(__file__).resolve().parents[1]
        for batch in ("claims-wave-1", "wave-1", "claims-wave-2", "wave-3"):
            with self.subTest(batch=batch), TemporaryDirectory() as tmp:
                dest = Path(tmp)
                kit = dest / "kit.zip"
                prepare_kit(root, batch, kit)
                with ZipFile(kit) as archive:
                    archive.extractall(dest)
                guide = (dest / "README.md").read_text(encoding="utf-8")
                ids = json.loads((dest / "editorial/assignments" / f"{batch}.json").read_text())
                self.assertIn(f"({len(ids)} records)", guide)
                self.assertIn(f"work/editorial__{batch}.outbox.json", guide)
                self.assertNotIn("<batch>", guide)
                self.assertNotIn("## Repository operation", guide)
                subprocess.run(["node", "scripts/editorial.mjs", "prepare", batch, "snapshot"],
                               check=True, cwd=dest)
                for filename in ("proposals.json", "sources.json"):
                    self.assertEqual((dest / "snapshot" / filename).read_bytes(),
                                     (dest / "work" / filename).read_bytes())
                self.assertEqual(parse_outbox_filename_meta(f"editorial__{batch}.outbox.json"),
                                 ("editorial-" + batch, 7, 0))

    def test_portable_mixed_citation_kit_matches_every_published_slip_witness(self):
        from prepare_editorial_kit import prepare_kit
        root = Path(__file__).resolve().parents[1]
        with TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            for folder in ("scripts", "src/lib", "docs"):
                (repo / folder).mkdir(parents=True)
                for file in (root / folder).glob("*.md" if folder == "docs" else "*.mjs"):
                    shutil.copyfile(file, repo / folder / file.name)
            packs = repo / "public/slips/packs"
            shutil.copytree(root / "public/slips/packs", packs)
            ledger = Path("public/ledgers/gimmick.json")
            (repo / ledger).parent.mkdir()
            shutil.copyfile(root / ledger, repo / ledger)
            records = [json.loads((repo / ledger).read_text(encoding="utf-8"))["citations"][0]]
            for file in sorted(packs.glob("*.json")):
                for entry in json.loads(file.read_text(encoding="utf-8"))["entries"]:
                    if entry["status"] == "published_slip":
                        records.extend(entry["citations"])
            roster = repo / "editorial/assignments/mixed.json"
            roster.parent.mkdir(parents=True)
            roster.write_text(json.dumps([r["id"] for r in records]), encoding="utf-8")
            bundle = Path(tmp) / "mixed.zip"
            prepare_kit(repo, "mixed", bundle)
            dest = Path(tmp) / "unpacked"
            with ZipFile(bundle) as archive:
                archive.extractall(dest)
            snapshot = json.loads((dest / "public/ledgers/snapshot.json").read_text(encoding="utf-8"))
            self.assertEqual(snapshot["citations"], records)
            subprocess.run(["node", "scripts/editorial.mjs", "prepare", "mixed", "check"],
                           check=True, cwd=dest)
            for file in ("proposals.json", "sources.json"):
                self.assertEqual((dest / "check" / file).read_bytes(), (dest / "work" / file).read_bytes())

    def test_editorial_packet_isolated_branch_retry_and_local_validation(self):
        from ingest_editorial import _push_branch
        from poll_drive_outbox import parse_outbox_filename_meta

        with TemporaryDirectory() as directory:
            root = Path(directory)
            repo = root / "checkout"
            repo.mkdir()
            remote = root / "origin.git"

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=repo, text=True).strip()

            git("init", "--quiet", "-b", "main")
            git("init", "--quiet", "--bare", str(remote))
            git("remote", "add", "origin", str(remote))
            git("config", "core.autocrlf", "false")
            git("config", "user.name", "Local test")
            git("config", "user.email", "fixture@example.org")
            git("commit", "--allow-empty", "-m", "Base")
            git("push", "origin", "main")
            git("checkout", "--detach")
            dest = "src/data/citation-editorial/test.json"
            target = repo / dest
            target.parent.mkdir(parents=True)
            target.write_text("{}\n", encoding="utf-8")
            result = {"batch": "test", "destination": dest}
            commit = _push_branch(repo, result)
            self.assertEqual(git("diff", "--name-only", "main", commit), dest)
            git("checkout", "--detach", "main")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("{}\n", encoding="utf-8")
            self.assertEqual(_push_branch(repo, result), commit)
            target.write_text('{"unexpected":true}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Conflicting"):
                _push_branch(repo, result)
            self.assertEqual(git("rev-parse", "main"), git("rev-parse", "origin/main"))

            packet = root / "editorial__wave-1.outbox.json"
            packet.write_text('{"job_type":"claim_pass1","batch":"wave-1"}', encoding="utf-8")
            self.assertEqual(parse_outbox_filename_meta(packet.name), ("editorial-wave-1", 7, 0))
            mcp = Mock()
            with patch.dict("os.environ", {"GITHUB_ACTIONS": "false"}), self.assertRaises(ValueError):
                process_local_bundle(packet, mcp, Path(__file__).resolve().parents[1], root / "work")
            mcp.call_tool.assert_not_called()

    def test_existing_claims_and_reviews_survive(self):
        review = {"review_id": "review-1"}
        old = [{"id": "C", "reviews": [review]}]
        self.assertTrue(compare(old, [], "ledger"))
        self.assertTrue(compare(old, [{"id": "C", "reviews": []}], "ledger"))
        self.assertTrue(compare(old, [{"id": "C", "reviews": [{"review_id": "replacement"}]}], "ledger"))
        self.assertTrue(compare(old, [{"id": "C", "reviews": [review, {"review_id": "new"}]}], "ledger"))
        new = {"id": "C", "revision": 1, "content_fingerprint": "fp", "reviews": [review, {
            "review_id": "new", "claim_revision": 1, "prompt_version": "test-v1", "material_fingerprint_at_review": "fp"}]}
        self.assertFalse(compare(old, [new], "ledger"))

    def test_offline_correction_preserves_objection_but_cannot_backdate_approval(self):
        objection = dict(claim_revision=1, recommendation="revise", objections=["Check date."],
                         material_fingerprint_at_review="prior", prompt_version="test")
        claim = dict(id="C", revision=2, content_fingerprint="new", reviews=[objection],
                     revision_history=[{"content_fingerprint": "prior"}, {"content_fingerprint": "new"}])
        self.assertFalse(compare([], [claim], "ledger"))
        objection["recommendation"] = "uphold"
        objection["objections"] = []
        self.assertTrue(compare([], [claim], "ledger"))

    def test_gemini_audit_bundle_reaches_draft_pr(self):
        cid = "CERT-100-001"
        plate = b"RIFF0000WEBPfixture"
        digest = hashlib.sha256(plate).hexdigest()
        offline = f"/scans/test/{cid}.webp"
        published = f"/scans/test/{cid}.{digest}.webp"
        client = McpBatchClient.__new__(McpBatchClient)
        client.mcp_url = "https://example.test/mcp"
        client.session = Mock()
        reply = {"hosted_path": published, "bytes": len(plate), "sha256": digest}
        client.session.post.return_value.json.return_value = [
            {"id": f"up_1_{cid}", "result": {"content": [{"text": json.dumps(reply)}]}}
        ]
        calls = []
        def call(name, args, request_id):
            calls.append((name, args))
            if name == "get_target_brief":
                return {"latest_run": {"run_id": "R100", "block_number": 100, "status": "AWAITING_AUDIT"}}
            if name == "open_case_pull_request":
                return {"pr_number": 12}
            return {}
        client.call_tool = call
        with TemporaryDirectory() as directory:
            root = Path(directory)
            bundle = root / "audit.dragnet.zip"
            with ZipFile(bundle, "w") as zf:
                zf.writestr("outbox_job.json", json.dumps({
                    "job_type": "pass2", "target_id": "TGT-001", "case_slug": "test",
                    "run_id": "R100", "agent_name": "gemini-auditor", "open_draft_pr": True,
                }))
                zf.writestr("citations.json", json.dumps([{
                    "id": cid, "slug": cid.lower(), "case_slug": "test", "headword": "test",
                    "attested_form": "test", "publication_year": 1890, "sort_date": "1890-01-01",
                    "record_type": "attestation", "verification_level": "discovered", "short_gloss": "trial",
                    "source_publication": "Example Gazette", "source_url": "https://example.test/scan",
                    "page_and_column": "p. 1", "verbatim_quote": "An example.",
                    "scan": {"hosted_path": offline},
                }]))
                zf.writestr(f"scans/{cid}.webp", plate)
                zf.writestr("case.md", f"[Scan]({offline})")
            result = process_local_bundle(bundle, client, None, root / "stage")
        self.assertEqual(result["pull_request"]["pr_number"], 12)
        self.assertEqual([name for name, _ in calls], [
            "get_target_brief", "save_run_artifacts_and_advance", "upsert_citations",
            "save_run_artifacts_and_advance", "open_case_pull_request",
        ])
        self.assertEqual(calls[2][1]["citations"][0]["scan"]["hosted_path"], published)
        self.assertIn(published, calls[3][1]["case_markdown"])
        self.assertTrue(calls[4][1]["draft"])

    def test_gemini_legacy_paths_follow_their_own_batch_reply(self):
        client = McpBatchClient.__new__(McpBatchClient)
        client.mcp_url = "https://example.test/mcp"
        client.session = Mock()
        citations, scans, replies = {}, {}, []
        with TemporaryDirectory() as directory:
            for i in (1, 2):
                cid = f"CERT-100-00{i}"
                data = f"plate-{i}".encode()
                digest = hashlib.sha256(data).hexdigest()
                scan = Path(directory) / f"{cid}.webp"
                scan.write_bytes(data)
                scans[cid] = scan
                legacy = f"/scans/test/{cid}.webp"
                citations[cid] = {"publication_year": 1890, "scan": {"hosted_path": legacy}}
                payload = {"hosted_path": f"/scans/test/{cid}.{digest}.webp", "sha256": digest, "bytes": len(data)}
                replies.append({"id": f"up_{i}_{cid}", "result": {"content": [{"text": json.dumps(payload)}]}})
            client.session.post.return_value.json.return_value = list(reversed(replies))
            count, manifest = client.upload_scans_chunked("test", citations, scans)
            self.assertEqual(count, 2)
            for cid, citation in citations.items():
                path = citation["scan"]["hosted_path"]
                digest = hashlib.sha256(scans[cid].read_bytes()).hexdigest()
                self.assertEqual(path, f"/scans/test/{cid}.{digest}.webp")
                self.assertEqual(manifest[path]["sha256"], digest)

    def test_multivolume_final_inherits_d1_scan_paths_and_retries_r2_10001(self):
        cid_prior = "CERT-6400-107"
        cid_final = "CERT-6400-408"
        prior_digest = hashlib.sha256(b"RIFF0000WEBPprior").hexdigest()
        prior_r2 = f"/scans/cockamamie/{cid_prior}.{prior_digest}.webp"
        final_plate = b"RIFF0000WEBPfinal"
        final_digest = hashlib.sha256(final_plate).hexdigest()
        final_r2 = f"/scans/cockamamie/{cid_final}.{final_digest}.webp"

        client = McpBatchClient.__new__(McpBatchClient)
        client.mcp_url = "https://example.test/mcp"
        client.public_origin = "https://example.test"
        client.session = Mock()

        transient_err = {
            "id": f"up_1_{cid_final}",
            "result": {"isError": True, "content": [{"text": "ERROR: head: We encountered an internal error. Please try again. (10001)"}]},
        }
        ok_reply = {
            "id": f"up_1_{cid_final}",
            "result": {"content": [{"text": json.dumps({"hosted_path": final_r2, "bytes": len(final_plate), "sha256": final_digest})}]},
        }
        resp_fail, resp_ok = Mock(), Mock()
        resp_fail.json.return_value = [transient_err]
        resp_ok.json.return_value = [ok_reply]
        client.session.post.side_effect = [resp_fail, resp_ok]

        upserted = []
        advanced_dossier = []
        def call(name, args, request_id):
            if name == "get_target_brief":
                return {
                    "target": {"status": "CLAIMING_DISCOVERY"},
                    "latest_run": {"run_id": "RUN-6400-cockamamie", "block_number": 6400, "status": "CLAIMING_DISCOVERY"},
                    "existing_citations": [{"id": cid_prior, "scan_hosted_path": prior_r2}],
                }
            if name == "upsert_citations":
                upserted.extend(args["citations"])
                return {"upserted_count": len(args["citations"])}
            if name == "save_run_artifacts_and_advance":
                advanced_dossier.append(args.get("dossier_markdown", ""))
                return {"status": args["next_status"]}
            return {}
        client.call_tool = call

        with patch("poll_drive_outbox.time.sleep"), TemporaryDirectory() as directory:
            root = Path(directory)
            bundle = root / "04_pass1__TGT-007__cockamamie__final.dragnet.zip"
            with ZipFile(bundle, "w") as zf:
                zf.writestr("outbox_job.json", json.dumps({
                    "job_type": "pass1", "target_id": "TGT-007", "case_slug": "cockamamie",
                    "run_id": "RUN-6400-cockamamie", "provisional_block": 6400,
                    "agent_name": "gemini-proposer-cockamamie", "next_status": "AWAITING_AUDIT",
                }))
                zf.writestr("citations.json", json.dumps([
                    {
                        "id": cid_prior, "slug": cid_prior.lower(), "case_slug": "cockamamie", "headword": "cockamamie",
                        "attested_form": "cockamanies", "publication_year": 1907, "sort_date": "1907-06-11",
                        "record_type": "contextual_evidence", "verification_level": "discovered", "short_gloss": "prior shard",
                        "source_publication": "Evening World", "source_url": "https://example.test/107",
                        "page_and_column": "p. 10", "verbatim_quote": "A verbatim quote from part one shard over forty chars.",
                        "scan": {"hosted_path": f"/scans/cockamamie/{cid_prior}.webp"},
                    },
                    {
                        "id": cid_final, "slug": cid_final.lower(), "case_slug": "cockamamie", "headword": "cockamamie",
                        "attested_form": "cockamanies", "publication_year": 1920, "sort_date": "1920-01-01",
                        "record_type": "contextual_evidence", "verification_level": "discovered", "short_gloss": "final shard",
                        "source_publication": "Toys Mag", "source_url": "https://example.test/408",
                        "page_and_column": "p. 68", "verbatim_quote": "A verbatim quote from final shard over forty characters.",
                        "scan": {"hosted_path": f"/scans/cockamamie/{cid_final}.webp"},
                    },
                ]))
                zf.writestr(f"scans/{cid_final}.webp", final_plate)
                zf.writestr("dossier.md", f"Plates: /scans/cockamamie/{cid_prior}.webp and /scans/cockamamie/{cid_final}.webp")
            res = process_local_bundle(bundle, client, None, root / "stage")

        self.assertEqual(res["next_status"], "AWAITING_AUDIT")
        by_id = {c["id"]: c for c in upserted}
        self.assertEqual(by_id[cid_prior]["scan"]["hosted_path"], prior_r2)
        self.assertEqual(by_id[cid_final]["scan"]["hosted_path"], final_r2)
        self.assertIn(prior_r2, advanced_dossier[0])
        self.assertIn(final_r2, advanced_dossier[0])



    def test_offboard_direct_pass2_auto_claims_and_remaps_colliding_target_and_block(self):
        cid_in = "CERT-8300-101"
        cid_out = "CERT-8900-101"
        plate = b"RIFF0000WEBPoffboard"
        digest = hashlib.sha256(plate).hexdigest()
        published = f"/scans/canoodle/{cid_out}.{digest}.webp"

        client = McpBatchClient.__new__(McpBatchClient)
        client.mcp_url = "https://example.test/mcp"
        client.public_origin = "https://example.test"
        client.session = Mock()
        reply = {"hosted_path": published, "bytes": len(plate), "sha256": digest}
        client.session.post.return_value.json.return_value = [
            {"id": f"up_1_{cid_out}", "result": {"content": [{"text": json.dumps(reply)}]}}
        ]

        calls = []
        def call(name, args, request_id):
            calls.append((name, args))
            if name == "get_target_brief":
                raise RuntimeError("MCP tool error: ERROR: Target 'canoodle' not found in D1 targets table.")
            if name == "claim_next_target":
                return {
                    "claimed_run": {
                        "run_id": "RUN-8900-canoodle",
                        "block_number": 8900,
                        "target_id": "TGT-168",
                        "headword": "canoodle",
                        "slug": "canoodle",
                        "status": "CLAIMING_DISCOVERY",
                    }
                }
            if name == "open_case_pull_request":
                return {"pr_number": 58}
            return {"ok": True}
        client.call_tool = call

        with TemporaryDirectory() as directory:
            root = Path(directory)
            bundle = root / "01_pass2__canoodle__final.dragnet.zip"
            with ZipFile(bundle, "w") as zf:
                zf.writestr("outbox_job.json", json.dumps({
                    "job_type": "pass2",
                    "target_id": "TGT-165",
                    "provisional_block": 8300,
                    "case_slug": "canoodle",
                    "headword": "canoodle",
                    "baseline_year": 1864,
                    "proposer_agent": "gemini-proposer-canoodle",
                    "agent_name": "gemini-redteam-canoodle",
                    "open_draft_pr": True,
                }))
                zf.writestr("citations.json", json.dumps([{
                    "id": cid_in,
                    "slug": cid_in.lower(),
                    "case_slug": "canoodle",
                    "headword": "canoodle",
                    "attested_form": "canoodle",
                    "publication_year": 1830,
                    "sort_date": "1830-01-01",
                    "record_type": "attestation",
                    "verification_level": "agent_verified",
                    "masthead_date_verified": True,
                    "short_gloss": "Early songster witness.",
                    "source_publication": "Glasgow Shamrock",
                    "source_url": "https://example.test/shamrock",
                    "source_check": {"url": "https://example.test/shamrock", "locator": "p. 12",
                                     "locator_kind": "page", "printed_year": 1830, "excerpt": "A full diplomatic transcription"},
                    "page_and_column": "p. 12",
                    "verbatim_quote": "A full diplomatic transcription exceeding forty characters on the scan.",
                    "scan": {"hosted_path": f"/scans/canoodle/{cid_in}.webp"},
                }]))
                zf.writestr(f"scans/{cid_in}.webp", plate)
                zf.writestr("case.md", f"---\ntargetId: 'TGT-165'\ncaseNumber: 'Case 8300'\nledgerSlug: 'canoodle'\nauthorCitation: 'Callahan, Joshua'\n---\nRef CERT-8300-101 [Scan](/scans/canoodle/{cid_in}.webp).")
            res = process_local_bundle(bundle, client, None, root / "stage")

        self.assertEqual(res["run_id"], "RUN-8900-canoodle")
        self.assertEqual(res["pull_request"]["pr_number"], 58)
        self.assertEqual([name for name, _ in calls], [
            "get_target_brief",
            "claim_next_target",
            "save_run_artifacts_and_advance",
            "save_run_artifacts_and_advance",
            "upsert_citations",
            "save_run_artifacts_and_advance",
            "open_case_pull_request",
        ])
        self.assertEqual(calls[1][1]["slug"], "canoodle")
        self.assertEqual(calls[4][1]["target_id"], "TGT-168")
        self.assertEqual(calls[4][1]["citations"][0]["id"], cid_out)
        self.assertIn("targetId: 'TGT-168'", calls[5][1]["case_markdown"])
        self.assertIn("Case 8900", calls[5][1]["case_markdown"])
        self.assertIn(published, calls[5][1]["case_markdown"])

    def test_open_pr_outbox_ticket(self):
        client = McpBatchClient.__new__(McpBatchClient)
        calls = []
        def call(name, args, request_id):
            calls.append((name, args))
            return {"pr_number": 56}
        client.call_tool = call
        with TemporaryDirectory() as directory:
            ticket = Path(directory) / "00_open_pr__RUN-5200-cahoots.outbox.json"
            ticket.write_text(json.dumps({
                "job_type": "open_pr",
                "run_id": "RUN-5200-cahoots",
                "draft": False,
            }), encoding="utf-8")
            res = process_local_bundle(ticket, client, None, Path(directory) / "stage")
        self.assertEqual(res["pull_request"]["pr_number"], 56)
        self.assertEqual(calls, [("open_case_pull_request", {"run_id": "RUN-5200-cahoots", "draft": False})])

    def test_per_case_r2_scan_manifest_merge(self):
        import validate_claims
        import validate_submission

        sha_base = "a" * 64
        sha_case_a = "b" * 64
        sha_override = "c" * 64
        with TemporaryDirectory() as directory:
            pub = Path(directory) / "public"
            (pub / "data" / "r2-scan-manifests").mkdir(parents=True)
            (pub / "data" / "r2-scan-manifest.json").write_text(
                json.dumps({
                    "/scans/legacy/CERT-100-101.webp": {"bytes": 1000, "sha256": sha_base},
                    "/scans/alpha/CERT-200-101.webp": {"bytes": 1111, "sha256": sha_base},
                }),
                encoding="utf-8",
            )
            (pub / "data" / "r2-scan-manifests" / "alpha.json").write_text(
                json.dumps({
                    "/scans/alpha/CERT-200-101.webp": {"bytes": 2222, "sha256": sha_override},
                    "/scans/alpha/CERT-200-102.webp": {"bytes": 3333, "sha256": sha_case_a},
                }),
                encoding="utf-8",
            )

            merged_claims = validate_claims.read_scan_manifest(pub)
            self.assertEqual(merged_claims["/scans/legacy/CERT-100-101.webp"]["sha256"], sha_base)
            self.assertEqual(merged_claims["/scans/alpha/CERT-200-101.webp"]["sha256"], sha_override)
            self.assertEqual(merged_claims["/scans/alpha/CERT-200-102.webp"]["bytes"], 3333)

            merged_sub, errs = validate_submission.load_r2_scan_manifest(pub)
            self.assertEqual(errs, [])
            self.assertEqual(merged_sub, merged_claims)

            # Duplicate entry across two per-case manifests must report an error
            (pub / "data" / "r2-scan-manifests" / "beta.json").write_text(
                json.dumps({"/scans/alpha/CERT-200-102.webp": {"bytes": 3333, "sha256": sha_case_a}}),
                encoding="utf-8",
            )
            _, dup_errs = validate_submission.load_r2_scan_manifest(pub)
            self.assertTrue(any("Duplicate scan entry" in e for e in dup_errs))

    def test_fingerprint_vectors_and_reprint_lineage_invariance(self):
        import validate_claims

        vec_path = Path(__file__).resolve().parent.parent / "tests" / "fingerprint-vectors.json"
        vec = json.loads(vec_path.read_text(encoding="utf-8"))
        cit = dict(vec["sample_citation"])
        clm = dict(vec["sample_claim"])
        exp = vec["expected"]

        with TemporaryDirectory() as directory:
            pub = Path(directory) / "public"
            pub.mkdir()
            self.assertEqual(
                validate_claims.compute_citation_material_fingerprint(cit, pub),
                exp["citation_material_fingerprint"],
            )
            cit_with_stemma = dict(
                cit,
                verification_level="human_verified",
                reprint_of="Bangor Daily News (24 Feb 1893)",
                stemma_cluster_id="bucksport-1893-electric-plant",
            )
            self.assertEqual(
                validate_claims.compute_citation_material_fingerprint(cit_with_stemma, pub),
                exp["citation_material_fingerprint"],
            )
            ctx = validate_claims.FingerprintContext({cit["id"]: cit_with_stemma}, {clm["id"]: clm}, pub)
            self.assertEqual(
                validate_claims.compute_claim_evidence_fingerprints(clm, ctx),
                exp["claim_evidence_fingerprints"],
            )
            self.assertEqual(
                validate_claims.compute_claim_content_fingerprint(clm, ctx),
                exp["claim_content_fingerprint"],
            )

    def test_verification_floor_and_prose_claim_cross_refs_and_reprint_cycles(self):
        import validate_claims
        import validate_submission

        vec_path = Path(__file__).resolve().parent.parent / "tests" / "fingerprint-vectors.json"
        vec = json.loads(vec_path.read_text(encoding="utf-8"))

        with TemporaryDirectory() as directory:
            root = Path(directory)
            pub = root / "public"
            (pub / "ledgers").mkdir(parents=True)
            (pub / "claims").mkdir(parents=True)
            (root / "src" / "content" / "cases").mkdir(parents=True)

            disc_cit = dict(vec["sample_citation"], verification_level="discovered")
            (pub / "ledgers" / "gimmick.json").write_text(
                json.dumps({
                    "schema_version": "3.0",
                    "ledger_id": "gimmick",
                    "case_number": "Case 900",
                    "target_id": "TGT-001",
                    "headword": "gimmick",
                    "publication_status": "working_paper",
                    "publication_status_note": "Test",
                    "updated_at": "2026-12-09",
                    "prior_art_baselines": {},
                    "citations": [disc_cit],
                }),
                encoding="utf-8",
            )
            clm = dict(vec["sample_claim"])
            clm["content_fingerprint"] = vec["expected"]["claim_content_fingerprint"]
            clm["revision_history"] = [{
                "revision": 1,
                "date": "2026-12-09",
                "author": "Callahan, Joshua",
                "summary": "Initial extraction.",
                "content_fingerprint": vec["expected"]["claim_content_fingerprint"],
            }]
            (pub / "claims" / "gimmick.json").write_text(
                json.dumps({
                    "schema_version": "1.0",
                    "claim_ledger_id": "gimmick",
                    "case_slug": "gimmick",
                    "case_number": "Case 900",
                    "target_id": "TGT-001",
                    "headword": "gimmick",
                    "updated_at": "2026-12-09",
                    "summary_note": None,
                    "claims": [clm],
                }),
                encoding="utf-8",
            )
            res_floor = validate_claims.validate_claims(root_dir=root)
            self.assertFalse(res_floor["ok"])
            self.assertTrue(any("cannot rest solely on 'discovered'" in e for e in res_floor["errors"]))

            ver_cit = dict(disc_cit, verification_level="agent_verified")
            (pub / "ledgers" / "gimmick.json").write_text(
                json.dumps({
                    "schema_version": "3.0",
                    "ledger_id": "gimmick",
                    "case_number": "Case 900",
                    "target_id": "TGT-001",
                    "headword": "gimmick",
                    "publication_status": "working_paper",
                    "publication_status_note": "Test",
                    "updated_at": "2026-12-09",
                    "prior_art_baselines": {},
                    "citations": [ver_cit],
                }),
                encoding="utf-8",
            )
            res_ok = validate_claims.validate_claims(root_dir=root)
            self.assertTrue(res_ok["ok"], res_ok["errors"])

            md_file = root / "src" / "content" / "cases" / "gimmick.md"
            md_file.write_text(
                "---\nledgerSlug: 'gimmick'\ntargetId: 'TGT-001'\nauthorCitation: 'Callahan, Joshua'\n---\n"
                "Body cites CERT-900-101 and ghost CLM-900-999 plus withdrawn CLM-900-002.\n",
                encoding="utf-8",
            )
            case_errs = validate_submission.validate_case_file(
                md_file,
                {"gimmick": {"CERT-900-101"}},
                None,
                {"CLM-900-001": ("gimmick.json", "active"), "CLM-900-002": ("gimmick.json", "withdrawn")},
            )
            self.assertTrue(any("CLM-900-999" in e for e in case_errs))
            self.assertTrue(any("non-active claim 'CLM-900-002'" in e for e in case_errs))

            cyc = validate_submission.detect_reprint_cycles({
                "CERT-900-101": "CERT-900-102",
                "CERT-900-102": "CERT-900-101",
            })
            self.assertEqual(len(cyc), 1)

    def test_cross_family_paleography_export_and_import_decorrelation(self):
        import cross_family_paleography
        import record_claim_review
        import validate_claims

        vec_path = Path(__file__).resolve().parent.parent / "tests" / "fingerprint-vectors.json"
        vec = json.loads(vec_path.read_text(encoding="utf-8"))
        exp_fp = vec["expected"]["claim_content_fingerprint"]

        with TemporaryDirectory() as directory:
            root = Path(directory)
            pub = root / "public"
            (pub / "ledgers").mkdir(parents=True)
            (pub / "claims").mkdir(parents=True)
            (root / "src" / "content" / "cases").mkdir(parents=True)

            cit = dict(vec["sample_citation"], publication_year=1530, verbatim_quote="a pedlars frenche or a gyberiſhe")
            (pub / "ledgers" / "gimmick.json").write_text(
                json.dumps({
                    "schema_version": "3.0",
                    "ledger_id": "gimmick",
                    "case_number": "Case 900",
                    "target_id": "TGT-001",
                    "headword": "gimmick",
                    "publication_status": "working_paper",
                    "publication_status_note": "Test",
                    "updated_at": "2026-12-09",
                    "prior_art_baselines": {},
                    "citations": [cit],
                }),
                encoding="utf-8",
            )
            clm = dict(vec["sample_claim"])
            (pub / "claims" / "gimmick.json").write_text(
                json.dumps({
                    "schema_version": "1.0",
                    "claim_ledger_id": "gimmick",
                    "case_slug": "gimmick",
                    "case_number": "Case 900",
                    "target_id": "TGT-001",
                    "headword": "gimmick",
                    "updated_at": "2026-12-09",
                    "summary_note": None,
                    "claims": [dict(clm, content_fingerprint=exp_fp, revision_history=[{
                        "revision": 1,
                        "date": "2026-12-09",
                        "author": "Callahan, Joshua",
                        "summary": "Init",
                        "content_fingerprint": exp_fp,
                    }])],
                }),
                encoding="utf-8",
            )
            validate_claims.stamp_claim_ledger_fingerprints([pub / "claims" / "gimmick.json"], root_dir=root)
            claim = json.loads((pub / "claims/gimmick.json").read_bytes())["claims"][0]
            fp, ev = validate_claims.compute_all_fingerprints(root_dir=root)
            cid = claim["id"]
            snapshot = record_claim_review.review_snapshot(claim, fp[cid], ev[cid])
            scopes = ["transcription", "archival", "baseline", "linguistic_argument", "structural"]
            refs = list(ev[cid])
            record_args = [
                "--expected-snapshot", snapshot, "--recommendation", "uphold",
                "--inspected-refs", ",".join(refs), "--scopes", ",".join(scopes),
                "--prompt-version", "test-v1",
                "--root", str(root),
                "--slug", "gimmick",
                "--id", "CLM-900-001",
                "--status", "independently_agent_reviewed",
                "--reviewer", "Pass 2 Red-Team",
                "--model-version", "gemini-3-pro",
                "--findings", "Initial Gemini scan check.",
            ]

            ledger_file = pub / "claims/gimmick.json"
            before = ledger_file.read_bytes()
            for option in ("--expected-snapshot", "--recommendation", "--inspected-refs", "--scopes"):
                args = record_args.copy()
                idx = args.index(option)
                del args[idx:idx+2]
                with self.assertRaisesRegex(SystemExit, option):
                    record_claim_review.main(args)
                self.assertEqual(ledger_file.read_bytes(), before)
            self.assertEqual(record_claim_review.main(record_args), 0)

            bundle_dir = root / "bundle"
            self.assertEqual(cross_family_paleography.main([
                "export", "--root", str(root), "--out", str(bundle_dir)
            ]), 0)

            tmpl = json.loads((bundle_dir / "verdicts.template.json").read_text(encoding="utf-8"))
            self.assertEqual(tmpl[0]["recommendation"], "")
            self.assertEqual(tmpl[0]["inspected_evidence_refs"], [])
            tmpl[0].update(inspected_evidence_refs=refs, review_scopes=scopes, prompt_version="test-v2", recommendation="uphold")
            same_verdict = root / "same.json"
            same_verdict.write_text(json.dumps([dict(
                tmpl[0],
                reviewer_id="Second Gemini Run",
                model_version="gemini-2.5-pro",
                findings="Same family test.",
            )]), encoding="utf-8")
            self.assertEqual(cross_family_paleography.main([
                "import", "--root", str(root), "--bundle", str(bundle_dir), "--verdicts", str(same_verdict)
            ]), 1)

            cross_verdict = root / "cross.json"
            cross_verdict.write_text(json.dumps([dict(
                tmpl[0],
                reviewer_id="Cross-Family Audit (Claude)",
                model_version="claude-opus-4-6",
                findings="Verified 1530 long-s gyberiſhe reading independently.",
            )]), encoding="utf-8")
            self.assertEqual(cross_family_paleography.main([
                "import", "--root", str(root), "--bundle", str(bundle_dir), "--verdicts", str(cross_verdict)
            ]), 0)
            partial = root / "partial.json"
            verdict = json.loads(cross_verdict.read_bytes())[0]
            verdict.update(model_version="other-family", review_scopes=["structural"])
            partial.write_text(json.dumps([verdict]), encoding="utf-8")
            self.assertEqual(cross_family_paleography.main([
                "import", "--root", str(root), "--bundle", str(bundle_dir), "--verdicts", str(partial),
                "--dry-run", "--allow-same-family"
            ]), 1)
            updated_claims = json.loads((pub / "claims" / "gimmick.json").read_text(encoding="utf-8"))
            self.assertEqual(len(updated_claims["claims"][0]["reviews"]), 2)
            dissent = record_args.copy()
            dissent[dissent.index("uphold")] = "revise"
            dissent[dissent.index("Pass 2 Red-Team")] = "Another reviewer"
            dissent.extend(["--objection", "Reinspect the printed date."])
            self.assertEqual(record_claim_review.main(dissent), 0)
            disputed = json.loads(ledger_file.read_bytes())["claims"][0]
            self.assertEqual(disputed["review_status"], "unreviewed")
            self.assertEqual(disputed["reviews"][:-1], updated_claims["claims"][0]["reviews"])
            self.assertEqual(disputed["reviews"][-1]["recommendation"], "revise")
            self.assertEqual(disputed["reviews"][-1]["objections"], ["Reinspect the printed date."])


    def test_astro_frontmatter_schema_gate_rejects_missing_fields_and_passes_live_cases(self):
        import shutil
        import subprocess
        import sys
        import validate_submission

        repo_root = Path(__file__).resolve().parent.parent
        cases_dir = repo_root / "src" / "content" / "cases"
        if cases_dir.is_dir():
            for cf in sorted(cases_dir.glob("*.md")):
                raw = cf.read_text(encoding="utf-8")
                parts = raw.split("---", 2)
                self.assertGreaterEqual(len(parts), 3, cf.name)
                if validate_submission.yaml is not None:
                    fm = validate_submission.yaml.safe_load(parts[1]) or {}
                else:
                    fm = validate_submission.extract_frontmatter_fallback(parts[1])
                fm_errs = validate_submission.validate_astro_case_frontmatter(fm, parts[1], cf.name, None)
                self.assertEqual(fm_errs, [], f"{cf.name} failed Astro frontmatter check: {fm_errs}")

        with TemporaryDirectory() as directory:
            root = Path(directory)
            bad_md = root / "incomplete.md"
            bad_md.write_text(
                "---\n"
                "title: 'Incomplete Case'\n"
                "ledgerSlug: 'incomplete'\n"
                "targetId: 'TGT-901'\n"
                "authorCitation: 'Callahan, Joshua'\n"
                "---\n"
                "Body citing CERT-901-101.\n",
                encoding="utf-8",
            )
            errs = validate_submission.validate_case_file(
                bad_md,
                {"incomplete": {"CERT-901-101"}},
                None,
                None,
                enforce_astro_schema=True,
            )
            for expected_field in ("featuredScanIds", "rejectedLeadIds", "reuseKit"):
                self.assertTrue(
                    any(expected_field in e for e in errs),
                    f"Expected {expected_field} in {errs}",
                )

            node_bin = shutil.which("node")
            if node_bin:
                validate_site_url = (repo_root / "scripts" / "validate-site.mjs").resolve().as_uri()
                sample_fm = "title: 'Incomplete'\nledgerSlug: 'incomplete'\nreuseKit:\n  wikipediaPrimaryRef: 'Ref'\n"
                js_snippet = (
                    f"import {{ validateAstroFrontmatterText }} from {json.dumps(validate_site_url)};"
                    f"const errs = validateAstroFrontmatterText({json.dumps(sample_fm)}, 'incomplete.md');"
                    "console.log(JSON.stringify(errs));"
                )
                proc = subprocess.run(
                    [node_bin, "--input-type=module", "-e", js_snippet],
                    capture_output=True,
                    text=True,
                    check=True,
                )
                node_errs = json.loads(proc.stdout.strip())
                self.assertTrue(any("featuredScanIds" in e for e in node_errs), node_errs)
                self.assertTrue(any("rejectedLeadIds" in e for e in node_errs), node_errs)
                self.assertTrue(any("reuseKit.oedSlipSummary" in e for e in node_errs), node_errs)

    def test_outbox_preflight_blocks_missing_astro_fields_workspace_hygiene_and_discovered_attestations(self):
        repo_root = Path(__file__).resolve().parent.parent
        cid = "CERT-9100-101"
        base_cid = "CERT-9100-102"
        plate = b"RIFF0000WEBPpreflightfixture"
        digest = hashlib.sha256(plate).hexdigest()
        offline = f"/scans/testword/{cid}.webp"
        published = f"/scans/testword/{cid}.{digest}.webp"

        valid_frontmatter = """---
title: 'Testword: An 1888 Gazette Witness'
subtitle: 'Primary-scan verification of the 1888 Gazette printing.'
headword: 'testword'
targetId: 'TGT-910'
caseNumber: 'Case 9100'
ledgerSlug: 'testword'
publicationStatus: 'working_paper'
publicationStatusNote: 'Working paper verified on primary scans.'
pubDate: '2026-12-20'
authorCitation: 'Callahan, Joshua'
priorArtSummary: 'OED Online opens at 1920 (CERT-9100-102).'
earliestKnownAttestation:
  form: 'testword'
  dateDisplay: '1920'
  year: 1920
  source: 'Oxford English Dictionary Online'
  citedIn: 'OED Online'
  url: 'https://www.oed.com/dictionary/testword_n'
  certId: 'CERT-9100-102'
earliestNewDiscovery:
  form: 'testword'
  dateDisplay: 'May 1, 1888'
  year: 1888
  source: 'Test Gazette, p. 2, col. 1'
  location: 'New York'
  antedatingSummary: 'Advances baseline by 32 years.'
  archiveUrl: 'https://example.test/archive/testgazette1888'
  certId: 'CERT-9100-101'
establishedFacts:
  - 'Test Gazette prints testword on May 1, 1888 (CERT-9100-101).'
originHypothesis:
  label: 'Origin unresolved'
  summary: 'Available evidence does not establish ultimate coinage.'
  boundaryNote: 'Earlier oral circulation remains possible.'
chronologyTimeline:
  - date: '1888-05-01'
    form: 'testword'
    source: 'Test Gazette, p. 2, col. 1'
    note: 'Verified primary newsprint witness.'
    certId: 'CERT-9100-101'
featuredScanIds:
  - 'CERT-9100-101'
rejectedLeadIds: []
reuseKit:
  wikipediaPrimaryRef: 'Test Gazette, May 1, 1888, p. 2.'
  wikipediaGuidance: 'Cite the 1888 Gazette printing.'
  wiktionaryQuote: '1888 May 1, Test Gazette, p. 2: testword.'
  adsLDispatch: 'Recovered May 1, 1888 Test Gazette witness.'
  oedSlipSummary: 'Submit 1888 Test Gazette antedating.'
---
Verified 32 years earlier via CERT-9100-101 (CLM-9100-001) against CERT-9100-102.
"""

        article = """---
title: The unexpected testword
deck: A printer left a clue.
caseSlug: testword
headword: testword
author: Joshua Callahan
authorCitation: 'Callahan, Joshua'
pubDate: '2026-12-20'
heroCertId: CERT-9100-101
featuredCertIds: [CERT-9100-101]
claimRefs: [CLM-9100-001]
atAGlanceStrip:
  - {year: '1888', label: First, detail: Gazette, certId: CERT-9100-101}
  - {year: '1920', label: Later, detail: Dictionary, certId: CERT-9100-102}
---
The [Gazette](/citations/cert-9100-101/) predates the [dictionary](/citations/cert-9100-102/).
Look closely at the [column](/citations/cert-9100-101/).
"""

        def build_bundle(dest_zip: Path, *, case_md_text: str, audit_text: str, att_ver_level: str,
                         story=None, open_pr=True, include_scan=True) -> None:
            citations = [
                {
                    "id": cid,
                    "slug": cid.lower(),
                    "case_slug": "testword",
                    "headword": "testword",
                    "attested_form": "testword",
                    "publication_year": 1888,
                    "sort_date": "1888-05-01",
                    "date_display": "May 1, 1888",
                    "record_type": "attestation",
                    "verification_level": att_ver_level,
                    "masthead_date_verified": True,
                    "short_gloss": "target lexical sense",
                    "source_publication": "Test Gazette",
                    "source_archive": "Internet Archive",
                    "source_url": "https://example.test/archive/testgazette1888",
                    "source_check": {"url": "https://example.test/archive/testgazette1888",
                                     "locator": "p. 2, col. 1", "locator_kind": "page", "printed_year": 1888,
                                     "excerpt": "the remarkable testword printed clearly"},
                    "page_and_column": "p. 2, col. 1",
                    "verbatim_quote": "They observed the remarkable testword printed clearly in the morning column.",
                    "linguistic_note": "Matches target noun sense.",
                    "analysis_notes": "Masthead May 1, 1888 verified on physical plate.",
                    "scan": {
                        "hosted_path": offline,
                        "rights_status": "public_domain_pre1931",
                        "rights_cleared": True,
                        "rights_note": "Published 1888 in the United States; public domain.",
                    },
                },
                {
                    "id": base_cid,
                    "slug": base_cid.lower(),
                    "case_slug": "testword",
                    "headword": "testword",
                    "attested_form": "testword",
                    "publication_year": 1920,
                    "sort_date": "1920-01-01",
                    "date_display": "1920",
                    "record_type": "contextual_evidence",
                    "verification_level": "agent_verified",
                    "short_gloss": "OED baseline entry",
                    "source_publication": "Oxford English Dictionary Online",
                    "source_archive": "OED Online",
                    "source_url": "https://www.oed.com/dictionary/testword_n",
                    "source_check": {"url": "https://www.oed.com/dictionary/testword_n",
                                     "locator_kind": "entry", "locator": "s.v. testword, n.",
                                     "printed_year": 1920, "dictionary": "OED", "edition": "OED Online",
                                     "excerpt": "OED Online baseline entry"},
                    "page_and_column": "s.v. testword, n.",
                    "verbatim_quote": "OED Online baseline entry opening the noun sense at 1920.",
                    "linguistic_note": "Prior-art dictionary baseline.",
                    "analysis_notes": "Live baseline checked.",
                    "scan": {
                        "hosted_path": None,
                        "rights_status": "metadata_and_short_quote_only",
                        "rights_cleared": False,
                        "rights_note": "Modern dictionary baseline; short bibliographic citation only.",
                    },
                },
            ]
            vec = json.loads((repo_root / "tests" / "fingerprint-vectors.json").read_text(encoding="utf-8"))
            sample_clm = dict(
                vec["sample_claim"],
                id="CLM-9100-001",
                slug="clm-9100-001",
                case_slug="testword",
                headword="testword",
                target_lexeme="testword",
                short_label="1888 Test Gazette primary witness",
                statement="Test Gazette prints testword on May 1, 1888.",
                rationale="Verified directly on physical newsprint scan and masthead.",
                type="attestation",
                assessment="supported",
                review_status="unreviewed",
                is_principal=True,
                revision_history=[{
                    "revision": 1,
                    "date": "2026-12-20",
                    "author": "Callahan, Joshua",
                    "summary": "Initial audited claim ledger.",
                    "content_fingerprint": "0" * 64,
                }],
                evidence=[
                    {
                        "ref": cid,
                        "relationship": "supports",
                        "directness": "direct",
                        "reason": "Primary May 1, 1888 newsprint scan.",
                        "witness_note": None,
                    },
                    {
                        "ref": base_cid,
                        "relationship": "contextualizes",
                        "directness": "direct",
                        "reason": "1920 OED Online baseline.",
                        "witness_note": None,
                    },
                ],
            )
            claims = {
                "schema_version": "1.0",
                "claim_ledger_id": "testword",
                "case_slug": "testword",
                "case_number": "Case 9100",
                "target_id": "TGT-910",
                "headword": "testword",
                "updated_at": "2026-12-20",
                "summary_note": "Verified 1888 Test Gazette witness.",
                "claims": [sample_clm],
            }
            with ZipFile(dest_zip, "w") as zf:
                zf.writestr(
                    "outbox_job.json",
                    json.dumps(
                        {
                            "job_type": "pass2",
                            "target_id": "TGT-910",
                            "case_slug": "testword",
                            "run_id": "RUN-9100-testword",
                            "provisional_block": 9100,
                            "agent_name": "gemini-scheduled-redteam",
                            "next_status": "STAGE_B_PACK_READY",
                            "open_draft_pr": open_pr,
                        }
                    ),
                )
                zf.writestr("citations.json", json.dumps(citations))
                zf.writestr("claims.json", json.dumps(claims))
                zf.writestr("case.md", case_md_text)
                zf.writestr("audit_report.md", audit_text)
                zf.writestr("monograph.md", "# Testword Monograph\n\nClean public monograph prose.\n")
                zf.writestr("oed_slips.md", "# OED Submission Slip\n\n1888 May 1 Test Gazette p. 2.\n")
                if story is not None:
                    zf.writestr("article.md", story)
                if include_scan:
                    zf.writestr(f"scans/{cid}.webp", plate)

        def make_mock_client():
            c = McpBatchClient.__new__(McpBatchClient)
            c.mcp_url = "https://example.test/mcp"
            c.public_origin = "https://example.test"
            c.session = Mock()
            reply = {"hosted_path": published, "bytes": len(plate), "sha256": digest}
            c.session.post.return_value.json.return_value = [
                {"id": f"up_1_{cid}", "result": {"content": [{"text": json.dumps(reply)}]}}
            ]
            recorded = []

            def call(name, args, request_id):
                recorded.append((name, args))
                if name == "get_target_brief":
                    return {"latest_run": {"run_id": "RUN-9100-testword", "block_number": 9100, "status": "AWAITING_AUDIT"}}
                if name == "save_run_artifacts_and_advance":
                    return {"article_saved": bool(args.get("article_markdown"))}
                if name == "open_case_pull_request":
                    return {"pr_number": 165}
                return {}

            c.call_tool = call
            return c, recorded

        with TemporaryDirectory(dir=repo_root) as directory:
            root = Path(directory)

            # 1. Workspace path in audit_report.md fails pre-flight with zero MCP calls
            ws_sample = "/" + "working_dir" + "/c_" + "abcdef0123456789" + "/scratch"
            b_hygiene = root / "bad_hygiene.dragnet.zip"
            build_bundle(
                b_hygiene,
                case_md_text=valid_frontmatter,
                audit_text=f"Red-team audit generated from {ws_sample}.\n",
                att_ver_level="agent_verified",
            )
            client_a, calls_a = make_mock_client()
            with self.assertRaises(ValueError) as ctx_a:
                process_local_bundle(b_hygiene, client_a, repo_root, root / "stage_a")
            self.assertIn("audit_report.md", str(ctx_a.exception))
            self.assertEqual(calls_a, [])
            self.assertEqual(client_a.session.post.call_count, 0)

            # 2. Missing featuredScanIds / rejectedLeadIds / reuseKit fails pre-flight with zero MCP calls
            b_schema = root / "bad_schema.dragnet.zip"
            stripped_fm = "\n".join(
                line
                for line in valid_frontmatter.splitlines()
                if not line.startswith(("featuredScanIds:", "  - 'CERT-9100-101'", "rejectedLeadIds:", "reuseKit:"))
                and not line.startswith(("  wikipedia", "  wiktionary", "  adsL", "  oedSlip"))
            )
            build_bundle(
                b_schema,
                case_md_text=stripped_fm,
                audit_text="# Clean Audit Report\n\nAll plates verified.\n",
                att_ver_level="agent_verified",
            )
            client_b, calls_b = make_mock_client()
            with self.assertRaises(ValueError) as ctx_b:
                process_local_bundle(b_schema, client_b, repo_root, root / "stage_b")
            self.assertIn("featuredScanIds", str(ctx_b.exception))
            self.assertEqual(calls_b, [])
            self.assertEqual(client_b.session.post.call_count, 0)

            # 3. Discovered attestation fails pre-flight with zero MCP calls
            b_disc = root / "bad_discovered.dragnet.zip"
            build_bundle(
                b_disc,
                case_md_text=valid_frontmatter,
                audit_text="# Clean Audit Report\n\nAll plates verified.\n",
                att_ver_level="discovered",
            )
            client_c, calls_c = make_mock_client()
            with self.assertRaises(ValueError) as ctx_c:
                process_local_bundle(b_disc, client_c, repo_root, root / "stage_c")
            self.assertIn("discovered", str(ctx_c.exception))
            self.assertEqual(calls_c, [])
            self.assertEqual(client_c.session.post.call_count, 0)

            # 4. Clean, schema-complete bundle passes pre-flight + post-upsert full validation and opens PR
            b_clean = root / "clean.dragnet.zip"
            build_bundle(
                b_clean,
                case_md_text=valid_frontmatter,
                audit_text="# Clean Audit Report\n\nAll plates verified on physical newsprint.\n",
                att_ver_level="agent_verified",
            )
            client_ok, calls_ok = make_mock_client()
            res_ok = process_local_bundle(b_clean, client_ok, repo_root, root / "stage_ok")
            self.assertEqual(res_ok["pull_request"]["pr_number"], 165)
            self.assertEqual(calls_ok[-1][0], "open_case_pull_request")

            # Validate each article before taking the review lock, uploading or upserting.
            def story_bundle(story, **options):
                path = root / "with_story.dragnet.zip"
                build_bundle(path, case_md_text=valid_frontmatter, audit_text="Clean audit.",
                             att_ver_level="agent_verified", story=story, **options)
                return path

            for bad, reason in [
                ("", "Empty article"),
                (article + "\nSee [p. 99](/citations/cert-9100-101/).", "conflicts with inspected page"),
                (article.replace("atAGlanceStrip:", "wrongKey:"), "atAGlanceStrip"),
                (article.replace("CLM-9100-001", "CLM-9100-999"), "claimRefs"),
                (article.replace("cert-9100-102", "cert-9100-999"), "cert-9100-999"),
                (article.replace("featuredCertIds: [CERT-9100-101]", "featuredCertIds: [CERT-9100-102]"), "featuredCertIds"),
                (article + " Raw CLM-9100-001", "raw claim"),
            ]:
                with self.subTest(reason=reason):
                    client, calls = make_mock_client()
                    with self.assertRaisesRegex(ValueError, reason):
                        process_local_bundle(story_bundle(bad), client, repo_root, root / "bad_story")
                    self.assertEqual(calls, [])
                    client.session.post.assert_not_called()

            # An offline review that refers to a provisional fingerprint must fail
            # before claiming a run, uploading evidence, or rewriting the review.
            with ZipFile(story_bundle(article)) as original:
                staged = {name: original.read(name) for name in original.namelist()}
            changed = json.loads(staged["claims.json"])
            reviewed = changed["claims"][0]
            reviewed["content_fingerprint"] = "0" * 64
            reviewed["reviews"] = [dict(review_id="REV-9100-001-01", reviewer_kind="independent_agent",
                claim_revision=1, material_fingerprint_at_review=reviewed["content_fingerprint"],
                evidence_fingerprints_at_review={})]
            staged["claims.json"] = json.dumps(changed).encode()
            # Exercise stale material with a correctly bound scan, so the earlier
            # attachment check cannot accidentally satisfy this assertion.
            staged["citations.json"] = staged["citations.json"].replace(offline.encode(), published.encode())
            packer = importlib.import_module("10_dragnet_batch_sync")
            with self.assertRaisesRegex(ValueError, "review snapshot.*CERT-9100-101"):
                packer.check_frozen_bundle(
                    {"claims.json": staged["claims.json"].decode(), "case.md": valid_frontmatter},
                    json.loads(staged["citations.json"]),
                    {offline: dict(cert_id=cid, sha256=digest, bytes=len(plate))},
                    "testword", "TGT-910", 9100, repo_root, root / "pack_snapshot", [])
            frozen = root / "frozen.dragnet.zip"
            with ZipFile(frozen, "w") as zf:
                for name, body in staged.items():
                    zf.writestr(name, body)
            client, calls = make_mock_client()
            with self.assertRaisesRegex(ValueError, "review snapshot"):
                process_local_bundle(frozen, client, repo_root, root / "stale_review")
            self.assertFalse(any(name in ("upsert_citations", "save_run_artifacts_and_advance") for name, *_ in calls))
            client.session.post.assert_not_called()

            # The production CLI must package the exact validated story only in the final volume.
            with ZipFile(story_bundle(article)) as zf:
                zf.extractall(root / "inputs")
            inputs = root / "inputs"
            out = root / "packed.dragnet.zip"
            cmd = [
                sys.executable, str(repo_root / "scripts" / "10_dragnet_batch_sync.py"), "pack-outbox-pass2",
                "--case-slug", "testword", "--agent-name", "auditor", "--target-id", "TGT-910",
                "--run-id", "RUN-9100-testword", "--case-md-file", str(inputs / "case.md"),
                "--claims-json-file", str(inputs / "claims.json"), "--article-md-file", str(inputs / "article.md"),
                "--shard-zips", str(root / "with_story.dragnet.zip"), "--out", str(out),
                "--scratch-dir", str(root / "pack-work"),
            ]
            for bad in (article + " Raw CERT-9100-101", article.replace("CLM-9100-001", "CLM-9100-999")):
                (inputs / "article.md").write_text(bad, encoding="utf-8")
                proc = subprocess.run(cmd, capture_output=True, text=True)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("article.md failed", proc.stderr)
                self.assertFalse(out.exists())
            (inputs / "article.md").write_text(article, encoding="utf-8")
            proc = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            with ZipFile(out) as zf:
                self.assertEqual(zf.read("article.md").decode(), article)
                self.assertIn("article.md", json.loads(zf.read("outbox_job.json"))["included_artifacts"])
            client, calls = make_mock_client()
            process_local_bundle(out, client, repo_root, root / "deferred")
            self.assertEqual(calls[-1][0], "save_run_artifacts_and_advance")
            self.assertEqual(calls[-1][1]["article_markdown"], article)
            for stage in ("preflight_val", "preupsert_val"):
                self.assertEqual((root / "deferred" / stage / "src/content/articles/testword.md").read_text(), article)

            # Run the scheduled command with a relative checkout and the reconciled claim file.
            checkout = root / "deferred" / "preflight_val"
            for source in ("scripts/validate_claims.py", "scripts/validate-claims.mjs",
                           "scripts/workspace-hygiene.mjs", "src/lib/scan-fingerprints.mjs", "src/lib/evidenceMentions.mjs", "src/lib/reviewPolicy.mjs", "src/lib/reviewMaterial.mjs",
                           "scripts/validate-article.mjs", "scripts/article-validation.mjs",
                           "src/lib/article-schema.mjs"):
                (checkout / source).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(repo_root / source, checkout / source)
            staged = cmd + ["--repo-dir", str(checkout.relative_to(root))]
            staged[staged.index("--claims-json-file") + 1] = str(checkout / "public/claims/testword.json")
            scheduled = subprocess.run(staged, cwd=root, capture_output=True, text=True)
            self.assertEqual(scheduled.returncode, 0, scheduled.stderr)

            split = subprocess.run(cmd + ["--max-volume-bytes", "181000"], capture_output=True, text=True)
            self.assertEqual(split.returncode, 0, split.stderr)
            volumes = json.loads(split.stdout)["volumes"]
            self.assertGreater(len(volumes), 1)
            for i, volume in enumerate(volumes):
                with ZipFile(volume["path"]) as zf:
                    self.assertEqual("article.md" in zf.namelist(), i == len(volumes) - 1)

            # An older Worker may silently ignore new input fields. Never drop a story on retry.
            client, calls = make_mock_client()
            client.call_tool = Mock(return_value={"latest_run": {
                "run_id": "RUN-9100-testword", "block_number": 9100, "status": "STAGE_B_PACK_READY",
            }})
            with self.assertRaisesRegex(RuntimeError, "no saved Word Story"):
                process_local_bundle(story_bundle(article), client, repo_root, root / "missing-saved")
            self.assertEqual(client.call_tool.call_count, 1)

            # A previous scan volume may have been assigned a different block by the Worker.
            client, calls = make_mock_client()
            prior = client.call_tool
            def remapped(name, args, request_id):
                if name == "get_target_brief":
                    return {"latest_run": {"run_id": "RUN-12000-testword", "block_number": 12000,
                                           "status": "AUDITING_REDTEAM"},
                            "existing_citations": [{"id": "CERT-12000-101", "scan_bytes": len(plate),
                                "scan_sha256": digest, "scan_hosted_path": published.replace("9100", "12000")}]}
                return prior(name, args, request_id)
            client.call_tool = remapped
            client.fetch_public_scan_entry = Mock(return_value={"bytes": len(plate), "sha256": digest})
            process_local_bundle(story_bundle(article, include_scan=False), client, repo_root, root / "remapped")
            self.assertEqual(calls[-2][1]["article_markdown"], article.replace("9100", "12000"))
            self.assertEqual(calls[-1][0], "open_case_pull_request")
            self.assertNotIn("article_markdown", calls[-1][1])
            client.session.post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
