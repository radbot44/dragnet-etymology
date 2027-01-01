"""End-to-end local slip preparation, independent review and publication gates."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import pack_slip_outbox as slips
import record_claim_review
from validate_claim_history import compare


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


class SlipIntake(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.repo = self.base / "site"
        self.repo.mkdir()
        self.review = self.base / "review"
        self.bundle = self.base / "submission.zip"
        self.source = self.base / "source.json"
        pack = load(ROOT / "public/slips/packs/pack-20400.json")
        entry = next(e for e in pack["entries"] if e["slug"] == "wrist-watch")
        entry["citations"][0]["source_check"] = {
            "url": entry["citations"][0]["source_url"], "locator": "p. 2", "locator_kind": "page",
            "printed_year": 1888, "excerpt": "now wear wrist watches.",
        }
        claim = entry["claims"][0]
        author = claim["revision_history"][-1]
        author.update(revision=1, summary="Test draft")
        claim.update(reviews=[], revision=1, revision_history=[author], review_status="unreviewed")
        slips._write_json(self.source, [entry])
        self.images = self.base / "images"
        self.images.mkdir()
        # Minimal VP8X header for the packer's dimension checker.
        header = b"RIFF" + bytes(4) + b"WEBPVP8X" + bytes(8)
        self.image = header + (2399).to_bytes(3, "little") + (1649).to_bytes(3, "little")
        (self.images / (entry["citations"][0]["id"] + ".webp")).write_bytes(self.image)

    def prepare(self):
        slips.prepare_for_review(self.source, self.images, self.repo, self.review)
        self.pack = self.review / "public/slips/packs/pack-20000.json"
        claim = load(self.pack)["entries"][0]["claims"][0]
        self.assertEqual(claim["reviews"], [])
        self.assertEqual(claim["review_status"], "unreviewed")
        self.assertEqual(claim["antedating_baseline"]["advancing_citation_ref"], "CERT-20000-001")
        fp, ev = record_claim_review.validate_claims.compute_all_fingerprints(root_dir=self.review)
        cid = claim["id"]
        snapshot = record_claim_review.review_snapshot(claim, fp[cid], ev[cid], load(self.pack)["entries"][0])
        args = ["--root", str(self.review), "--expected-snapshot", snapshot, "--recommendation", "uphold",
                "--scopes", "archival,transcription,baseline", "--inspected-refs", ",".join(ev[cid]), "--id", claim["id"], "--status", "independently_agent_reviewed",
                "--reviewer", "Test auditor", "--model-version", "test-model-1", "--prompt-version", "test-1",
                "--expected-fingerprint", claim["content_fingerprint"], "--findings", "Synthetic intake test."]
        before = self.pack.read_bytes()
        with self.assertRaisesRegex(SystemExit, "review_checks.comparison"):
            record_claim_review.main(args)
        self.assertEqual(self.pack.read_bytes(), before)
        checks = self.base / "checks.json"
        checks.write_text(json.dumps({"comparison": {
            "citation": "CERT-20000-001", "witness_pos": "noun", "baseline_pos": "noun",
            "witness_sense": "watch worn on the wrist", "baseline_sense": "watch worn on the wrist",
            "basis": "The fashion item describes wearing the watch on the wrist."
        }}), encoding="utf-8")
        self.assertEqual(record_claim_review.main(args + ["--checks", "@" + str(checks)]), 0)
        self.reviewed = load(self.pack)["entries"][0]
        slips.pack_slippack_zip(self.review, self.review / "scans", "fixture", "tester", self.bundle)

    def test_reviewed_bundle_is_immutable_and_idempotent(self):
        self.prepare()
        with zipfile.ZipFile(self.bundle) as z:
            self.assertEqual(z.read("original.json"), self.source.read_bytes())
            self.assertIn("/0/slip_number", json.loads(z.read("changed-fields.json")))
        # The temporary site has no Astro tree. Run the real validator for the
        # pack and claims, substituting only the whole-site integration check.
        (self.repo / "scripts").mkdir()
        for script in ("validate-slips.mjs", "validate-claims.mjs", "workspace-hygiene.mjs"):
            shutil.copyfile(ROOT / "scripts" / script, self.repo / "scripts" / script)
        (self.repo / "src/lib").mkdir(parents=True)
        shutil.copyfile(ROOT / "src/lib/scan-fingerprints.mjs", self.repo / "src/lib/scan-fingerprints.mjs")
        shutil.copyfile(ROOT / "src/lib/evidenceMentions.mjs", self.repo / "src/lib/evidenceMentions.mjs")
        shutil.copyfile(ROOT / "src/lib/reviewPolicy.mjs", self.repo / "src/lib/reviewPolicy.mjs")
        shutil.copyfile(ROOT / "src/lib/sourceChecks.mjs", self.repo / "src/lib/sourceChecks.mjs")
        shutil.copyfile(ROOT / "src/lib/reviewMaterial.mjs", self.repo / "src/lib/reviewMaterial.mjs")
        (self.repo / "scripts/validate-site.mjs").write_text("import './validate-claims.mjs';")
        def upload(pack, cid, year, image):
            digest = hashlib.sha256(image.read_bytes()).hexdigest()
            return f"/scans/slips/{pack}/{cid}.{digest}.webp", len(self.image), digest
        result = slips.ingest_slippack_bundle(self.bundle, self.repo, self.base / "job", upload)
        self.assertEqual(result["uploaded_scans"], 1)
        target = self.repo / "public/slips/packs/pack-20000.json"
        self.assertEqual(load(target)["entries"], [self.reviewed])
        duplicate = slips.ingest_slippack_bundle(self.bundle, self.repo, self.base / "job", self.fail)
        self.assertEqual(duplicate["status"], "all_duplicates_skipped")

    def test_stale_evidence_and_renumbering_rejected(self):
        self.prepare()
        with self.assertRaisesRegex(ValueError, "cannot be remapped"):
            slips._remap_entry_to_slip_number(self.reviewed, 21000, {})
        self.reviewed["citations"][0]["verbatim_quote"] += " changed"
        with self.assertRaisesRegex(ValueError, "fingerprint"):
            slips.validate_candidate_entries_offline([self.reviewed], self.review / "scans")

    def test_invalid_batch_fails_before_remote_write(self):
        self.prepare()
        with zipfile.ZipFile(self.bundle) as z:
            contents = {key: z.read(key) for key in z.namelist()}
        self.reviewed["prior_art_baselines"]["mw"]["baseline_date"] = "unindexed"
        contents["entries.json"] = json.dumps([self.reviewed])
        contents["changed-fields.json"] = json.dumps(list(slips._changed_fields(load(self.source), [self.reviewed])))
        with zipfile.ZipFile(self.bundle, "w") as z:
            for key, value in contents.items():
                z.writestr(key, value)
        with self.assertRaisesRegex(ValueError, "comparison disagrees"):
            slips.ingest_slippack_bundle(self.bundle, self.repo, self.base / "job", self.fail)
        self.assertFalse((self.repo / "public").exists())

    def test_rollback_preserves_prior_files(self):
        self.prepare()
        catalog = self.repo / "public/slips/catalog.min.json"
        catalog.parent.mkdir(parents=True)
        catalog.write_bytes(b"existing local work")
        original = slips.subprocess.run
        def run(args, **kwargs):
            if args[1] == "scripts/validate-site.mjs":
                raise RuntimeError("site error")
            if args[1] == "scripts/validate-slips.mjs":
                catalog.write_bytes(b"recompiled")
                return
            return original(args, **kwargs)
        with patch.object(slips.subprocess, "run", run), self.assertRaisesRegex(RuntimeError, "site error"):
            slips.ingest_slippack_bundle(self.bundle, self.repo, self.base / "job", self.fail)
        self.assertEqual(catalog.read_bytes(), b"existing local work")
        self.assertFalse(list(self.repo.rglob("pack-*.json")))

    def test_no_inferred_year_or_anonymous_proposal(self):
        entry = load(self.source)[0]
        del entry["citations"][0]["publication_year"]
        with self.assertRaisesRegex(ValueError, "publication_year"):
            slips.validate_candidate_entries_offline([entry], self.images)
        claim = entry["claims"][0]
        del claim["revision_history"][0]["model_version"]
        self.assertTrue(compare([], [claim], "public/slips/packs/pack-20000.json"))


if __name__ == "__main__":
    unittest.main()
