"""Keep active editorial queues disjoint from each other and completed work."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from prepare_editorial_queues import tasks


class QueueAssignments(unittest.TestCase):
    def write(self, name, obj):
        file = self.root / "editorial" / (name + ".json")
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(obj), encoding="utf-8")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.write("legacy-packets", {"earlier": "fixture"})
        self.write("assignments/earlier", ["CERT-100-001"])
        self.write("assignments/first", ["CERT-100-002"])
        self.write("assignments/second", ["CERT-100-003"])
        self.queues = [
            {"path": "citations/a", "batches": ["first"]},
            {"path": "citations/b", "batches": ["second"]},
        ]
        self.write("queues", self.queues)

    def test_batch_order_and_record_ownership(self):
        self.assertEqual(tasks(self.root), [("citations/a", "first"), ("citations/b", "second")])
        self.write("assignments/second", ["CERT-100-002"])
        with self.assertRaisesRegex(ValueError, "Overlapping"):
            tasks(self.root)
        self.write("assignments/second", ["CERT-100-001"])
        with self.assertRaisesRegex(ValueError, "overlaps earlier"):
            tasks(self.root)

    def test_completed_pending_duplicate_and_wrong_desk(self):
        self.write("pending/second", {})
        for batch in ("earlier", "second", "first", "claims-test"):
            with self.subTest(batch=batch):
                self.queues[1]["batches"] = [batch]
                self.write("queues", self.queues)
                with self.assertRaisesRegex(ValueError, "Invalid, completed or duplicate"):
                    tasks(self.root)
