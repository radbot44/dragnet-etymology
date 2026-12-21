"""Export a portable copy desk with only the assigned public citations."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED


def prepare_kit(root: Path, batch: str, destination: Path) -> None:
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        subprocess.run(["node", "scripts/citation-editorial.mjs", "prepare", batch, str(work)],
                       cwd=root, check=True)
        records = json.loads((work / "sources.json").read_text(encoding="utf-8"))
        for record in records:
            del record["record_url"], record["image_url"]
        with ZipFile(destination, "x", compression=ZIP_DEFLATED) as archive:
            for name in ["scripts/citation-editorial.mjs", "scripts/workspace-hygiene.mjs",
                         "src/lib/citationEditorial.mjs", f"editorial/assignments/{batch}.json"]:
                archive.write(root / name, name)
            archive.write(root / "docs/citation-editorial.md", "README.md")
            for name in ["sources.json", "proposals.json"]:
                archive.write(work / name, "work/" + name)
            archive.writestr("public/ledgers/snapshot.json", json.dumps({"citations": records}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batch")
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    prepare_kit(Path(__file__).resolve().parents[1], args.batch, args.destination)
