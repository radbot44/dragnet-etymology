"""Shared, offline-capable word correction packer. Only open needs network access."""
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.request import urlopen

CITATION = set("""attested_form record_type record_subtype publication_year date_display sort_date
    short_gloss source_publication source_archive source_url page_and_column verbatim_quote
    catalog_year masthead_year linguistic_note analysis_notes reprint_of stemma_cluster_id
    date_precision alternate_urls title""".split())
CLAIM = set("""target_lexeme case_section short_label statement rationale type assessment
    evidence_boundary limitations resolution_criteria evidence antedating_baseline
    negative_evidence_bounds""".split())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    require(len(dict(pairs)) == len(pairs), "Duplicate JSON key")
    return dict(pairs)


def parse(text):
    return json.loads(text, object_pairs_hook=unique)


def read(path):
    return parse(Path(path).read_text(encoding="utf-8"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def source_paths(slug):
    require(re.fullmatch(r"[a-z0-9][a-z0-9-]*", slug), "Invalid slug")
    return {"citation": f"public/ledgers/{slug}.json", "claim": f"public/claims/{slug}.json",
            "case": f"src/content/cases/{slug}.md", "article": f"src/content/articles/{slug}.md"}


def sources(word, root, revision=None):
    paths = source_paths(word["slug"])
    require(set(paths.values()) == set(word["sources"]), "Unexpected source list")
    data = {}
    for key, name in paths.items():
        file = root / name
        if revision and not file.exists():
            require(re.fullmatch("[a-f0-9]{40}", revision), "Invalid revision")
            url = f"https://raw.githubusercontent.com/radbot44/dragnet-etymology/{revision}/{name}"
            with urlopen(url, timeout=60) as response:
                raw = response.read()
            require(digest(raw.replace(b"\r\n", b"\n")) == word["sources"][name], "Wrong download " + name)
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(raw)
        text = file.read_text(encoding="utf-8")
        require(digest(text.encode()) == word["sources"][name], "Stale source " + name)
        data[key] = parse(text) if name.endswith(".json") else text
    return data


def findings(word, report):
    raw = report.read_text(encoding="utf-8").strip()
    require(digest(raw.encode()) == word["sha256"], "Wrong or truncated report")
    result = parse(raw)
    rows = [f for f in result["findings"] if f["outcome"] == "correct"]
    require(result["slug"] == word["slug"] and [r["target"] for r in rows] == word["ids"],
            "Wrong assignment")
    return rows


def sync_plate_metadata(scan, sha, size, dimensions):
    """Keep optional metadata on older ledgers in sync with replacement bytes."""
    width, height = dimensions
    for key, value in (("sha256", sha), ("bytes", size), ("width", width),
                       ("height", height), ("dimensions", f"{width}x{height}")):
        if key in scan:
            scan[key] = value


def plate(record, file, slug):
    from PIL import Image
    target = record["id"]
    scan = record.get("scan") or {}
    year = record.get("publication_year")
    require(isinstance(year, int) and (0 < year <= 1930 or scan.get("rights_cleared") is True),
            "Plate outside hosting policy " + target)
    require(file.stat().st_size <= 5_000_000, "Oversized plate " + target)
    raw = file.read_bytes()
    with Image.open(file, formats=["WEBP"]) as image:
        image.load()
        dimensions = image.size
    sha = digest(raw)
    hosted = f"/scans/{slug}/{target}.{sha}.webp"
    require(scan.get("hosted_path") != hosted, "Unchanged plate " + target)
    scan["hosted_path"] = hosted
    sync_plate_metadata(scan, sha, len(raw), dimensions)
    record["scan"] = scan
    for field, value in (("scan_hosted_path", hosted), ("hosted_path", hosted),
                         ("scan_sha256", sha), ("scan_bytes", len(raw))):
        if field in record:
            record[field] = value
    return "public" + hosted, raw


def apply(word, data, edits, folder, packing=False):
    """Apply the same restricted operations on both sides of the handoff, in memory."""
    ids = word["ids"]
    require(isinstance(edits, dict) and set(edits) == set(ids), "Cover each assigned ID exactly once")
    records = {r["id"]: r for r in data["citation"]["citations"] + data["claim"]["claims"]}
    assets = {}
    for target in ids:
        op = edits[target]
        require(isinstance(op, dict) and op and set(op) <= {"set", "case", "article", "plate", "exception"},
                "Invalid operation " + target)
        if "exception" in op:
            require(isinstance(op["exception"], str) and op["exception"].strip(), "Missing reason " + target)
        record = records[target]
        citation = target.startswith("CERT-")
        if "set" in op:
            values = op["set"]
            allowed = CITATION if citation else CLAIM
            require(isinstance(values, dict) and values and set(values) <= allowed, "Protected field " + target)
            for key, value in values.items():
                require(key not in record or record[key] != value, "Unchanged " + target + " " + key)
                record[key] = value
        if "plate" in op:
            require(citation, "Plate must have a citation ID")
            name, raw = plate(record, folder / (target + ".webp"), word["slug"])
            if packing:
                require(op["plate"] is True, "Use true for plate")
                op["plate"] = digest(raw)
            require(op["plate"] == digest(raw), "Plate mismatch " + target)
            assets[name] = raw
        for key in ("case", "article"):
            if key not in op:
                continue
            require(isinstance(op[key], list) and op[key], "Empty prose edit " + target)
            for pair in op[key]:
                require(isinstance(pair, list) and len(pair) == 2 and all(isinstance(x, str) for x in pair),
                        "Expected [old, new] " + target)
                old, new = pair
                _, delimiter, body = data[key].partition("\n---\n")
                require(delimiter and old.strip() and old != new and data[key].count(old) == 1 and old in body,
                        "Need unique exact text " + target)
                data[key] = data[key].replace(old, new, 1)
    return assets


def packet(queue, word, edits):
    return {"team": queue["team"], "slug": word["slug"], "reportHash": word["sha256"],
            "revision": queue["revision"], "edits": edits}


def main(cmd, manifest, slug, report=None):
    q = read(manifest)
    word = next(w for w in q["words"] if w["slug"] == slug)
    root = Path(slug)
    if cmd == "open":
        rows = findings(word, Path(report or (slug + ".return.json")))
        sources(word, root, q["revision"])
        (root / "findings.json").write_text(encode(rows), encoding="utf-8")
        edits = root / "edits.json"
        if not edits.exists():
            edits.write_text(encode(dict.fromkeys(word["ids"], {})), encoding="utf-8")
        print(slug, len(rows), "corrections")
    elif cmd == "pack":
        edits = read(root / "edits.json")
        assets = apply(word, sources(word, root), edits, root, packing=True)
        output = encode(packet(q, word, edits))
        require(len(output) <= 240000, "Shorten prose anchors to fit Governance")
        Path(slug + ".implementation.json").write_text(output, encoding="utf-8")
        print(slug, len(edits), "targets,", len(assets), "plates,",
              sum("exception" in op for op in edits.values()), "with exceptions")
    else:
        raise SystemExit("Use open or pack, then queue.json and slug")


if __name__ == "__main__":
    main(*sys.argv[1:])
