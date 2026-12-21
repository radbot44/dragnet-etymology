"""Export a portable copy desk with only the assigned public records."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED


def kit_instructions(root: Path, kind: str, batch: str, count: int, governance=False) -> str:
    guide = (root / f"docs/{kind}-editorial.md").read_text(encoding="utf-8")
    instructions, separator, _ = guide.partition("\n## Repository operation")
    if not separator or "editorial__<batch>.outbox.json" not in instructions:
        raise ValueError(f"Missing kit instructions for {kind}")
    rules = (root / "docs/editorial-issues.md").read_text(encoding="utf-8")
    instructions = instructions.replace("[Issue rules](editorial-issues.md)", rules.strip())
    if governance:
        instructions, marker, _ = instructions.partition("\nReturn only ")
        if not marker:
            raise ValueError("Missing delivery instructions")
        instructions += ("\nSubmit the exact checked work/editorial__<batch>.outbox.json and receipt "
                         "under your team's returns folder following files/dragnet-editorial/START.md "
                         "in Governance. Verify both, report totals and flags, then stop.\n")
    heading = f"## Assignment for `{batch}` ({count} records)"
    return instructions.replace("## Assignment", heading, 1).replace("<batch>", batch)


def prepare_kit(root: Path, batch: str, destination: Path, *, governance=False) -> None:
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        subprocess.run(["node", "scripts/editorial.mjs", "prepare", batch, str(work)],
                       cwd=root, check=True)
        records = json.loads((work / "sources.json").read_text(encoding="utf-8"))
        kind = "claim" if batch.startswith("claims-") else "citation"
        claims, citations = {}, {}
        for record in records:
            if kind == "claim":
                for item in [record["claim"], *record["evidence"]]:
                    group = claims if item["id"].startswith("CLM-") else citations
                    group[item["id"]] = item
            else:
                del record["record_url"], record["image_url"]
                citations[record["id"]] = record
        with ZipFile(destination, "x", compression=ZIP_DEFLATED) as archive:
            for name in ["scripts/citation-editorial.mjs", "scripts/editorial.mjs", "scripts/editorial-campaign.mjs",
                         "src/lib/editorialBatch.mjs", "src/lib/editorialSources.mjs", "src/lib/evidenceMentions.mjs",
                         "src/lib/claimEditorial.mjs", "scripts/workspace-hygiene.mjs",
                         "src/lib/citationEditorial.mjs", f"editorial/assignments/{batch}.json"]:
                archive.write(root / name, name)
            archive.writestr("README.md", kit_instructions(root, kind, batch, len(records), governance))
            for name in ["sources.json", "proposals.json"]:
                archive.write(work / name, "work/" + name)
            archive.writestr("public/ledgers/snapshot.json", json.dumps({"citations": list(citations.values())}))
            if claims:
                archive.writestr("public/claims/snapshot.json", json.dumps({"claims": list(claims.values())}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batch")
    parser.add_argument("destination", type=Path)
    parser.add_argument("--governance", action="store_true", help="Use the team queue for delivery")
    args = parser.parse_args()
    prepare_kit(Path(__file__).resolve().parents[1], args.batch, args.destination, governance=args.governance)
