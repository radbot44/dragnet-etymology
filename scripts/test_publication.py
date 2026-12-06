"""Regression checks for Gemini outbox uploads and publication comparisons."""
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import unittest
from unittest.mock import Mock, patch

from poll_drive_outbox import McpBatchClient, configured_folder, process_local_bundle
from validate_claim_history import compare


class PublicationTests(unittest.TestCase):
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

    def test_existing_claims_and_reviews_survive(self):
        review = {"review_id": "review-1"}
        old = [{"id": "C", "reviews": [review]}]
        self.assertTrue(compare(old, [], "ledger"))
        self.assertTrue(compare(old, [{"id": "C", "reviews": []}], "ledger"))
        self.assertTrue(compare(old, [{"id": "C", "reviews": [{"review_id": "replacement"}]}], "ledger"))
        self.assertFalse(compare(old, [{"id": "C", "reviews": [review, {"review_id": "new"}]}], "ledger"))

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


if __name__ == "__main__":
    unittest.main()
