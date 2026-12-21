"""Build the Governance queue inventory and portable kits into a fresh directory."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile

from prepare_editorial_kit import prepare_kit

ROOT = Path(__file__).resolve().parents[1]


def load(file):
    return json.loads(file.read_bytes())


def tasks(root):
    queues = load(root / "editorial/queues.json")
    assignments = root / "editorial/assignments"
    archived = set(load(root / "editorial/legacy-packets.json"))
    for folder in ("editorial/pending", "src/data/citation-editorial", "src/data/claim-editorial"):
        archived.update(path.stem for path in (root / folder).glob("*.json"))
    used = set()
    paths = set()
    batches = set()
    for queue in queues:
        path = queue["path"]
        if path in paths or not re.fullmatch(r"(claims|citations)/[a-z0-9-]+", path):
            raise ValueError(f"Duplicate or invalid team path {path}")
        paths.add(path)
        for batch in queue["batches"]:
            if (not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,47}", batch) or
                    batch in archived or batch in batches or
                    batch.startswith("claims-") != path.startswith("claims/")):
                raise ValueError(f"Invalid, completed or duplicate batch {batch}")
            batches.add(batch)
            ids = load(assignments / (batch + ".json"))
            if len(ids) != len(set(ids)) or used.intersection(ids):
                raise ValueError(f"Overlapping assignments in {batch}")
            used.update(ids)
    for batch in archived:
        if used.intersection(load(assignments / (batch + ".json"))):
            raise ValueError(f"Active assignment overlaps {batch}")
    return [(q["path"], b) for q in queues for b in q["batches"]]


def build(dest, task):
    team, batch = task
    bundle = dest / (batch + ".zip")
    prepare_kit(ROOT, batch, bundle, governance=True)
    run = dest / batch
    with ZipFile(bundle) as archive:
        archive.extractall(run)
    # Check reproducibility against the exported subset, including slip evidence.
    with tempfile.TemporaryDirectory() as test:
        subprocess.run(["node", "scripts/editorial.mjs", "prepare", batch, test],
                       cwd=run, check=True, stdout=subprocess.DEVNULL)
        for name in ("sources.json", "proposals.json"):
            if (Path(test) / name).read_bytes() != (run / "work" / name).read_bytes():
                raise ValueError(f"Snapshot mismatch for {batch} {name}")
    proposals = load(run / "work/proposals.json")["proposals"]
    return dict(team=team, batch=batch, records=len(proposals),
                holds=sum(bool(row["issues"]) for row in proposals),
                bytes=bundle.stat().st_size, sha256=hashlib.sha256(bundle.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    dest = parser.parse_args().destination.resolve()
    planned = tasks(ROOT)
    dest.mkdir(parents=True, exist_ok=False)
    with ThreadPoolExecutor(max_workers=3) as pool:
        inventory = list(pool.map(lambda task: build(dest, task), planned))
    (dest / "inventory.json").write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(inventory)} kits, {sum(row['records'] for row in inventory)} records")
