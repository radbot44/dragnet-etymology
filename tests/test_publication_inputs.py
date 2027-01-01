"""Regression tests for clipped quotation panels and late Pass 2 rejections."""
import importlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import pack_slip_outbox
import proof_plates as plates

sync = importlib.import_module("10_dragnet_batch_sync")


class ProofTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.spec = dict(page="page.png", masthead=[10, 5, 970, 100],
                         column=[100, 120, 900, 1600], quote=[140, 370, 880, 530],
                         target=[780, 400, 880, 440])
        self.page = Image.new("RGB", (1000, 1650), "white")

    def test_marker_never_overwrites_adjacent_lines_or_target(self):
        page = Image.new("RGB", (250, 170), "#eee6da")
        for y in (53, 60, 92):
            ImageDraw.Draw(page).rectangle((80, y, 157, y+6), fill="#28251f")
        before = page.copy()
        plates.mark_target(page, (0, 0, 250, 170), (75, 60, 165, 92))
        for y in (53, 60, 92):
            bounds = (79, y-1, 159, y+8)
            self.assertEqual(page.crop(bounds).tobytes(), before.crop(bounds).tobytes())
        self.assertNotEqual(before.getpixel((4, 70)), page.getpixel((4, 70)))
        self.assertNotEqual(before.getpixel((71, 70)), page.getpixel((71, 70)))

    def test_detail_follows_both_column_edges_and_all_quoted_lines(self):
        for target in ([100, 370, 180, 410], [820, 490, 900, 530]):
            spec = dict(self.spec, target=target, quote=[100, 370, 900, 530])
            context, detail, _ = plates.crops(spec, self.page.size)
            self.assertEqual(detail, (80, 350, 920, 550))
            self.assertTrue(plates.contains(context, detail))
        # Both corners of the passage must survive scaling in the final file.
        draw = ImageDraw.Draw(self.page)
        draw.rectangle((100, 370, 126, 395), fill="blue")
        draw.rectangle((874, 505, 899, 529), fill="green")
        path = self.base / "proof.webp"
        plates.render(self.page, self.page, spec, "Test", path)
        with Image.open(path) as proof:
            self.assertEqual(proof.size, plates.SIZE)
            detail = proof.crop(plates.DETAIL)
            self.assertGreater(detail.getpixel((50, 480))[2], 200)
            self.assertLess(detail.getpixel((50, 480))[0], 40)
            self.assertLess(detail.getpixel((1207, 678))[0], 40)
            self.assertGreater(detail.getpixel((1207, 678))[1], 80)

    def test_outside_or_inverted_regions_are_rejected_before_review(self):
        for key, box in (("target", [4, 5, 9, 8]), ("quote", [20, 200, 950, 600]),
                         ("column", [100, 20, 1001, 1600]), ("target", [825, 401, 810, 410])):
            with self.subTest(key=key), self.assertRaises(ValueError):
                plates.crops(dict(self.spec, **{key: box}), self.page.size)
        with self.assertRaisesRegex(ValueError, "too small"):
            plates.render(self.page, self.page, dict(self.spec, target=[780, 400, 880, 402]),
                          "Tiny text", self.base / "tiny.webp")

    def test_prepare_renders_before_ids_and_fingerprints(self):
        data = json.loads((ROOT / "public/slips/packs/pack-20400.json").read_bytes())
        entry = next(e for e in data["entries"] if e["slug"] == "wrist-watch")
        citation = entry["citations"][0]
        citation["source_check"] = dict(url=citation["source_url"], locator="p. 2", locator_kind="page",
                                        printed_year=1888, excerpt="now wear wrist watches.")
        claim = entry["claims"][0]
        author = dict(claim["revision_history"][-1], revision=1, summary="Test draft")
        claim.update(reviews=[], revision=1, revision_history=[author], review_status="unreviewed")
        draft, spec = self.base / "draft.json", self.base / "spec.json"
        draft.write_text(json.dumps([entry]), encoding="utf8")
        self.page.save(self.base / "page.png")
        self.page.save(self.base / "front.png")
        spec.write_text(json.dumps({entry["citations"][0]["id"]: dict(self.spec, header_page="front.png")}))
        output = self.base / "prepared"
        pack_slip_outbox.main(["prepare", "--repo-dir", str(self.base), "--plate-spec", str(spec),
                               "--entries-json", str(draft), "--out", str(output)])
        with Image.open(output / "scans/CERT-20000-001.webp") as scan:
            self.assertEqual(scan.size, plates.SIZE)
        self.assertTrue(json.loads((output / "public/slips/packs/pack-20000.json").read_bytes())
                        ["entries"][0]["claims"][0]["content_fingerprint"])


class PreflightTests(unittest.TestCase):
    def test_reviewed_scans_are_bound_before_pack_and_import(self):
        from poll_drive_outbox import check_frozen_scans
        cid = "CERT-9100-101"
        record = dict(id=cid, case_slug="testword", scan=dict(hosted_path=None))
        digest = "e"*64
        packaged = {cid: dict(cert_id=cid, sha256=digest)}
        path = f"/scans/testword/{cid}.{digest}.webp"
        with self.assertRaisesRegex(ValueError, "orphan proof"):
            check_frozen_scans([], packaged)
        for invalid in (None, path.replace(digest, "0"*64)):
            record["scan"]["hosted_path"] = invalid
            with self.assertRaisesRegex(ValueError, "packaged proof must be linked"):
                sync.check_frozen_bundle({"claims.json": '{"claims":[{"reviews":[{}]}]}'},
                                         [record], packaged, "testword", "TGT-910", 9100, ROOT, None, [])
        record["scan"]["hosted_path"] = path
        check_frozen_scans([record], packaged, {})
        check_frozen_scans([record], {}, {cid: path})
        with self.assertRaisesRegex(ValueError, "inherited scan changed"):
            check_frozen_scans([record], {}, {cid: path.replace(digest, "0"*64)})

    def test_new_decisions_use_the_same_scholarly_policy_as_the_recorder(self):
        from validate_claim_history import compare
        ref = "CERT-9900-001"
        review = dict(claim_revision=1, recommendation="uphold", prompt_version="1",
                      inspected_evidence_refs=[ref], material_fingerprint_at_review="frozen")
        claim = dict(id="CLM-9900-001", type="antedating", assessment="supported", revision=1,
                     evidence=[dict(ref=ref, directness="direct", relationship="supports")],
                     antedating_baseline=dict(advancing_citation_ref=ref, inspection_mode="directly_inspected"),
                     content_fingerprint="frozen", reviews=[review])
        def check():
            sync.check_publication_history(json.dumps({"claims": [claim]}), "example", None)
        self.assertEqual(compare([claim], [claim], "published"), [])
        with self.assertRaisesRegex(ValueError, "review_checks.comparison"):
            check()
        match = dict(citation=ref, witness_pos="verb", baseline_pos="adjective",
                     witness_sense="deceive", baseline_sense="deceive", basis="Test comparison")
        review["review_checks"] = dict(comparison=match)
        with self.assertRaisesRegex(ValueError, "grammatical"):
            check()
        match.update(witness_pos="noun", baseline_pos="noun", witness_sense="malingerer", baseline_sense="fit")
        with self.assertRaisesRegex(ValueError, "senses"):
            check()
        match.update(witness_sense="fit")
        check()
        match.update(citation="CERT-9900-002")
        with self.assertRaisesRegex(ValueError, "advancing witness"):
            check()
        claim.update(type="negative_evidence", antedating_baseline=None)
        absence = dict(forms=["duſt", "duff"], scope="The 1699 entry", typography="Long s resembles f.")
        review["review_checks"] = dict(absence=absence)
        with self.assertRaisesRegex(ValueError, "normalized search form dust"):
            check()
        absence["forms"].append("dust")
        check()
        claim.update(type="derivation", assessment="contradicted")
        review["review_checks"] = {}
        with self.assertRaisesRegex(ValueError, "counterexample"):
            check()
        counter = dict(citation=ref, observation="No hits", conflict="The proposed source is later.")
        review["review_checks"] = dict(counterexample=counter)
        with self.assertRaisesRegex(ValueError, "search silence"):
            check()
        counter.update(observation="The proposed source describes an event in 1929.")
        with self.assertRaisesRegex(ValueError, "contradicting"):
            check()
        claim["evidence"][0]["relationship"] = "contradicts"
        check()
        review["inspected_evidence_refs"] = []
        with self.assertRaisesRegex(ValueError, "inspected direct"):
            check()
        claim.update(type="rebuttal", assessment="supported")
        review.update(inspected_evidence_refs=[ref], review_checks={})
        with self.assertRaisesRegex(ValueError, "counterexample"):
            check()
        review.update(recommendation="revise", objections=["Check the earlier date."])
        check()

    def test_objection_may_precede_correction_but_approval_may_not(self):
        review = dict(claim_revision=1, recommendation="uphold", prompt_version="1",
                      material_fingerprint_at_review="first")
        claim = dict(id="CLM-9900-001", revision=2, content_fingerprint="second",
                     revision_history=[dict(revision=1, content_fingerprint="first")], reviews=[review])
        def check():
            sync.check_publication_history(json.dumps({"claims": [claim]}), "example", None)
        with self.assertRaisesRegex(ValueError, "reviewed revision 1, current 2"):
            check()
        review.update(recommendation="revise", objections=["Correct the date"])
        check()
        review.update(claim_revision=2, recommendation="uphold")
        with self.assertRaisesRegex(ValueError, "frozen current"):
            check()
        review.update(material_fingerprint_at_review="second")
        check()

    def test_antedating_requires_its_actual_advancing_witness(self):
        citations = [dict(id="CERT-9900-001", verification_level="agent_verified"),
                     dict(id="CERT-9900-002", verification_level="discovered")]
        claim = dict(id="CLM-9900-001", lifecycle_status="active", assessment="supported",
                     type="antedating", evidence=[dict(ref=c["id"], relationship="supports") for c in citations],
                     antedating_baseline=dict(advancing_citation_ref="CERT-9900-002"))
        raw = json.dumps({"claims": [claim]})
        self.assertIn("advancing citation", sync.validate_claims_verification_floor_local(raw, citations)[0])
        citations[1]["verification_level"] = "agent_verified"
        self.assertEqual(sync.validate_claims_verification_floor_local(raw, citations), [])


if __name__ == "__main__":
    unittest.main()
