import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from implement_word import apply, parse


class ImplementationTest(unittest.TestCase):
    def setUp(self):
        self.word = {"slug": "sample", "ids": ["CERT-100-001", "CLM-100-001"]}
        self.record = {"id": "CERT-100-001", "publication_year": 1900}
        self.data = {"citation": {"citations": [self.record]},
                     "claim": {"claims": [{"id": "CLM-100-001"}]},
                     "case": "---\ntitle: Title\n---\nText here."}
        self.edits = {"CERT-100-001": {"set": {"page_and_column": "p. 1"}},
                      "CLM-100-001": {"exception": "Unresolved wording"}}

    def test_mixed_return(self):
        self.edits["CERT-100-001"]["case"] = [["Text here.", "Corrected."]]
        apply(self.word, self.data, self.edits, Path("."))
        self.assertEqual(self.record["page_and_column"], "p. 1")
        self.assertTrue(self.data["case"].endswith("Corrected."))
        self.assertEqual(self.data["claim"]["claims"], [{"id": "CLM-100-001"}])

    def test_rejects_unassigned_missing_or_duplicate_ids(self):
        for edits in ({}, {**self.edits, "CERT-100-002": {"exception": "x"}}):
            with self.assertRaises(ValueError):
                apply(self.word, self.data, edits, Path("."))
        with self.assertRaises(ValueError):
            parse('{"id": 1, "id": 2}')

    def test_protected_fields_and_anchors(self):
        for op in ({"set": {"reviews": []}}, {"set": {"review_status": "human_reviewed"}},
                   {"set": {"id": "other"}}, {"case": [["Title", "Other"]]},
                   {"case": [["stale", "Other"]]}, {"exception": ""}, {}):
            with self.assertRaises(ValueError):
                apply(self.word, self.data, {**self.edits, "CERT-100-001": op}, Path("."))

    def test_sidecar_is_bound_to_its_bytes_and_rights(self):
        from PIL import Image
        self.record["scan"] = {"sha256": "old", "bytes": 1, "width": 1, "height": 1,
                               "dimensions": "1x1", "rights_status": "us_public_domain_pre_1931"}
        self.edits["CERT-100-001"] = {"plate": True}
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            file = folder / "CERT-100-001.webp"
            Image.new("RGB", (2, 2)).save(file)
            writes = apply(self.word, self.data, self.edits, folder, packing=True)
            self.assertIn("public" + self.record["scan"]["hosted_path"], writes)
            scan = self.record["scan"]
            self.assertEqual(scan["sha256"], self.edits["CERT-100-001"]["plate"])
            self.assertEqual(scan["bytes"], file.stat().st_size)
            self.assertEqual((scan["width"], scan["height"], scan["dimensions"]), (2, 2, "2x2"))
            self.assertEqual(scan["rights_status"], "us_public_domain_pre_1931")
            self.record.pop("scan")
            Image.new("RGB", (2, 2), "white").save(file)
            with self.assertRaisesRegex(ValueError, "mismatch"):
                apply(self.word, self.data, self.edits, folder)
            self.record["publication_year"] = 1931
            with self.assertRaisesRegex(ValueError, "policy"):
                apply(self.word, self.data, self.edits, folder)


if __name__ == "__main__":
    unittest.main()
