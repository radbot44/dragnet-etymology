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


if __name__ == "__main__":
    unittest.main()
