#!/usr/bin/env python3
"""Reference Variant Generator, Phonological Contact Scorer & Certificate Verifier.

Module: 03_ocr_phonetic_harness.py
Project: DRAgNEt (Deep Research Agent Network for Etymology)
Zero-dependency Python 3 library used by Task Agents 100-800.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple
from urllib.parse import urlencode

VALID_ERAS: Tuple[str, ...] = ("newsprint", "early-modern", "all")

OCR_SUBS: Tuple[Tuple[str, str], ...] = (
    ("m", "rn"),
    ("m", "nn"),
    ("rn", "m"),
    ("h", "li"),
    ("h", "b"),
    ("d", "cl"),
    ("cl", "d"),
    ("w", "vv"),
    ("e", "c"),
    ("c", "e"),
    ("i", "l"),
    ("l", "i"),
    ("t", "l"),
    ("u", "n"),
    ("n", "u"),
    ("s", "f"),
    ("ss", "fs"),
    ("g", "q"),
    ("o", "a"),
)

EARLY_MODERN_OCR_SUBS: Tuple[Tuple[str, str], ...] = (
    ("s", "ſ"),
    ("ſ", "s"),
    ("ſ", "f"),
    ("ss", "ſſ"),
    ("ss", "ſf"),
    ("sh", "ſh"),
    ("st", "ſt"),
    ("c", "t"),
    ("t", "c"),
    ("r", "t"),
    ("t", "r"),
    ("m", "in"),
    ("m", "ni"),
    ("in", "m"),
    ("w", "vv"),
    ("vv", "w"),
    ("u", "v"),
    ("v", "u"),
    ("i", "j"),
    ("j", "i"),
)

PHONETIC_SUBS: Tuple[Tuple[str, str], ...] = (
    ("ph", "f"),
    ("f", "ph"),
    ("sh", "sch"),
    ("sh", "s"),
    ("ck", "k"),
    ("c", "k"),
    ("dg", "g"),
    ("j", "g"),
    ("g", "j"),
    ("oo", "ou"),
    ("oo", "u"),
    ("ee", "ea"),
    ("ey", "y"),
    ("ey", "ie"),
    ("y", "ie"),
    ("y", "ey"),
    ("ie", "y"),
    ("in", "ing"),
    ("ing", "in"),
    ("wh", "w"),
    ("z", "s"),
    ("s", "z"),
    ("ll", "l"),
    ("l", "ll"),
    ("dd", "d"),
    ("mm", "m"),
    ("nn", "n"),
    ("gg", "g"),
    ("bb", "b"),
    ("pp", "p"),
    ("tt", "t"),
)

EARLY_MODERN_ORTHO_SUBS: Tuple[Tuple[str, str], ...] = (
    ("v", "u"),
    ("u", "v"),
    ("j", "i"),
    ("w", "vv"),
    ("vv", "w"),
    ("i", "y"),
    ("y", "i"),
    ("ish", "ishe"),
    ("ish", "yshe"),
    ("isle", "ile"),
    ("dg", "g"),
    ("ck", "k"),
    ("k", "ck"),
    ("en", "ẽ"),
    ("em", "ẽ"),
    ("on", "õ"),
    ("om", "õ"),
    ("an", "ã"),
    ("am", "ã"),
)

MACRON_EXPANSIONS: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    ("ã", ("an", "am")),
    ("ā", ("an", "am")),
    ("ẽ", ("en", "em")),
    ("ē", ("en", "em")),
    ("ĩ", ("in", "im")),
    ("ī", ("in", "im")),
    ("õ", ("on", "om")),
    ("ō", ("on", "om")),
    ("ũ", ("un", "um")),
    ("ū", ("un", "um")),
)

UNSTRESSED_VOWELS = ("a", "e", "i", "o", "u")

VALID_STATUSES: Set[str] = {
    "PRIMARY-SCAN-VERIFIED",
    "CORPUS-TEXT-CANDIDATE",
    "PHONOLOGICAL-HYPOTHESIS",
    "FALSIFIED-MYTH",
    "BASELINE-LITERATURE",
}

REQUIRED_CERT_FIELDS: Tuple[str, ...] = (
    "certificate_id",
    "target_id",
    "headword",
    "epistemic_status",
    "discovery_type",
    "baseline_year",
    "attested_year",
    "attested_spelling",
    "source_publication",
    "source_archive",
    "source_url",
    "verbatim_quote",
    "semantic_sense_match",
    "proper_noun_or_homograph_ruled_out",
    "scan_inspected",
    "masthead_date_verified",
    "ocr_ghost_ruled_out",
    "auditor_notes",
)


def _validate_era(era: str) -> str:
    norm = era.strip().lower()
    if norm not in VALID_ERAS:
        raise ValueError(f"Unsupported era {era!r}; expected one of {VALID_ERAS}")
    return norm


def expand_early_modern_abbreviations(text: str) -> List[str]:
    """Expand Early Modern nasal tildes/macrons (`ẽ` -> `en`/`em`, `õ` -> `on`/`om`), long-`ſ`, and `vv`."""
    s = text.strip()
    normalized_long_s = s.replace("ſ", "s").replace("VV", "W").replace("vv", "w")
    forms: Set[str] = {s, normalized_long_s}
    for base in list(forms):
        frontier = {base}
        for glyph, repls in MACRON_EXPANSIONS:
            if glyph in base:
                nxt: Set[str] = set()
                for item in frontier:
                    if glyph in item:
                        for r in repls:
                            nxt.add(item.replace(glyph, r, 1))
                    else:
                        nxt.add(item)
                frontier = nxt
        forms.update(frontier)
    lower = normalized_long_s.lower()
    if lower in {"ye", "yᵉ"}:
        forms.add("the")
    elif lower in {"yt", "yᵗ"}:
        forms.add("that")
    return sorted(forms)


def _apply_single_pass_subs(word: str, rules: Sequence[Tuple[str, str]]) -> Set[str]:
    out: Set[str] = set()
    lower = word.lower()
    for src, dst in rules:
        start = 0
        while True:
            idx = lower.find(src, start)
            if idx == -1:
                break
            candidate = lower[:idx] + dst + lower[idx + len(src):]
            if len(candidate) >= 2:
                out.add(candidate)
            start = idx + 1
    return out


def _apply_early_modern_positional_orthography(base: str) -> Set[str]:
    out: Set[str] = set()
    for expanded in expand_early_modern_abbreviations(base):
        w = expanded.lower()
        out.add(w)
        if w.startswith("u") and len(w) > 2:
            out.add("v" + w[1:])
        if "v" in w[1:]:
            out.add(w[0] + w[1:].replace("v", "u"))
        if w.startswith("j") and len(w) > 2:
            out.add("i" + w[1:])
        if w.endswith("e") and len(w) > 3:
            stem = w[:-1]
            out.add(stem)
            if len(stem) > 3 and stem[-1] == stem[-2] and stem[-1] not in UNSTRESSED_VOWELS:
                out.add(stem[:-1])
        elif len(w) >= 3 and w[-1] not in UNSTRESSED_VOWELS:
            out.add(w + "e")
            out.add(w + w[-1] + "e")
    return out


def generate_ocr_variants(
    word: str,
    max_edits: int = 1,
    cap: int = 120,
    era: str = "newsprint",
) -> List[str]:
    norm_era = _validate_era(era)
    if norm_era == "newsprint":
        rules: Tuple[Tuple[str, str], ...] = OCR_SUBS
    elif norm_era == "early-modern":
        rules = EARLY_MODERN_OCR_SUBS + OCR_SUBS
    else:
        rules = OCR_SUBS + EARLY_MODERN_OCR_SUBS

    seed_forms: Set[str] = {word.lower().strip()}
    if norm_era in {"early-modern", "all"}:
        seed_forms.update(s.lower() for s in expand_early_modern_abbreviations(word))

    frontier: Set[str] = set(seed_forms)
    visited: Set[str] = set(seed_forms)
    for _ in range(max_edits):
        nxt: Set[str] = set()
        for item in frontier:
            nxt.update(_apply_single_pass_subs(item, rules))
        nxt -= visited
        visited.update(nxt)
        frontier = nxt
        if len(visited) >= cap:
            break
    return sorted(visited)[:cap]


def generate_phonetic_variants(
    word: str,
    cap: int = 120,
    era: str = "newsprint",
) -> List[str]:
    norm_era = _validate_era(era)
    base = word.lower().strip()
    variants: Set[str] = {base}

    if norm_era in {"newsprint", "all"}:
        variants.update(_apply_single_pass_subs(base, PHONETIC_SUBS))
    if norm_era in {"early-modern", "all"}:
        em_seeds = _apply_early_modern_positional_orthography(base)
        variants.update(em_seeds)
        variants.update(_apply_single_pass_subs(base, EARLY_MODERN_ORTHO_SUBS))
        for s in list(em_seeds):
            variants.update(_apply_single_pass_subs(s, [("i", "y"), ("y", "i"), ("v", "u"), ("j", "i")]))
        if norm_era == "early-modern":
            variants.update(_apply_single_pass_subs(base, PHONETIC_SUBS))

    for i in range(1, len(base) - 1):
        ch = base[i]
        if ch in UNSTRESSED_VOWELS:
            for v in UNSTRESSED_VOWELS:
                if v != ch:
                    variants.add(base[:i] + v + base[i + 1:])

    if base.endswith("s") and len(base) > 4:
        variants.add(base[:-1])
    else:
        variants.add(base + "s")
        if norm_era in {"early-modern", "all"} and not base.endswith("e"):
            variants.add(base + "es")
    if base.endswith("e") and len(base) > 4:
        variants.add(base[:-1] + "ing")
        variants.add(base + "d")

    return sorted(variants)[:cap]


def compile_dirty_ocr_regex(word: str, era: str = "newsprint") -> re.Pattern[str]:
    norm_era = _validate_era(era)
    newsprint_classes: Dict[str, str] = {
        "a": "[aou]",
        "b": "[bh]",
        "c": "[ce]",
        "d": "(?:d|cl)",
        "e": "[eco]",
        "f": "[fsſ]",
        "g": "[gq]",
        "h": "(?:h|li|b)",
        "i": "[il1!]",
        "l": "[li1t]",
        "m": "(?:m|rn|nn)",
        "n": "[nu]",
        "o": "[oa0]",
        "r": "[r]",
        "s": "[sfſz]",
        "t": "[tl]",
        "u": "[un]",
        "w": "(?:w|vv)",
        "y": "[yv]",
        "z": "[zs]",
    }
    early_modern_classes: Dict[str, str] = {
        "a": "[aouãā]",
        "b": "[bh]",
        "c": "[cetk]",
        "d": "(?:d|cl)",
        "e": "[ecoẽē]",
        "f": "[fsſ]",
        "g": "[gqj]",
        "h": "(?:h|li|b)",
        "i": "[iyjl1!ĩī]",
        "j": "[jiy]",
        "l": "[li1t]",
        "m": "(?:m|rn|nn|in|ni)",
        "n": "[nuẽõã]",
        "o": "[oa0õō]",
        "r": "[rt]",
        "s": "[sfſz]",
        "t": "[tlcr]",
        "u": "[uvnũū]",
        "v": "[vu]",
        "w": "(?:w|vv|uu)",
        "y": "[yiv]",
        "z": "[zs]",
    }
    char_classes = newsprint_classes if norm_era == "newsprint" else early_modern_classes

    pieces: List[str] = []
    clean = word.lower().strip().replace("ſ", "s")
    idx = 0
    while idx < len(clean):
        ch = clean[idx]
        if norm_era in {"early-modern", "all"} and idx + 1 < len(clean) and clean[idx + 1] == ch and ch not in UNSTRESSED_VOWELS and ch.isalpha():
            cls = char_classes.get(ch, re.escape(ch))
            pieces.append(f"{cls}{{1,2}}")
            idx += 2
            continue
        if ch == " ":
            pieces.append(r"\s+")
        elif ch == "-":
            pieces.append(r"[-\s]*")
        else:
            pieces.append(char_classes.get(ch, re.escape(ch)))
        idx += 1

    joiner = r"(?:-\s*\n\s*|\s*-?\s*)?"
    suffix = r"e?s?\b" if norm_era in {"early-modern", "all"} else r"s?\b"
    pattern = r"\b" + joiner.join(pieces) + suffix
    return re.compile(pattern, re.IGNORECASE)


ARTICULATORY_CLASS: Dict[str, str] = {
    "p": "P", "b": "P", "f": "P", "v": "P",
    "t": "T", "d": "T",
    "s": "S", "z": "S", "c": "S", "j": "S",
    "k": "K", "g": "K", "q": "K", "x": "K", "h": "K",
    "m": "N", "n": "N",
    "l": "L", "r": "L",
    "w": "W", "y": "W",
}


def consonant_skeleton(form: str) -> str:
    s = expand_early_modern_abbreviations(form)[-1].lower().strip().replace("ſ", "s")
    for dg, repl in (
        ("sh", "s"), ("sch", "s"), ("ch", "s"), ("tch", "s"),
        ("ph", "f"), ("th", "t"), ("gh", "k"), ("ck", "k"),
        ("ng", "n"), ("qu", "k"), ("wh", "w"),
    ):
        s = s.replace(dg, repl)
    classes: List[str] = []
    for ch in s:
        cls = ARTICULATORY_CLASS.get(ch)
        if cls and (not classes or classes[-1] != cls):
            classes.append(cls)
    return "".join(classes)


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def score_phonological_contact(
    english_headword: str,
    donor_form: str,
    donor_attested_year: Optional[int] = None,
    english_baseline_year: Optional[int] = None,
) -> Dict[str, Any]:
    skel_en = consonant_skeleton(english_headword)
    skel_do = consonant_skeleton(donor_form)
    dist = _levenshtein(skel_en, skel_do)
    max_len = max(len(skel_en), len(skel_do), 1)
    skeleton_similarity = round(1.0 - (dist / max_len), 4)

    chronology_ok = True
    if donor_attested_year is not None and english_baseline_year is not None:
        chronology_ok = donor_attested_year <= english_baseline_year

    return {
        "english_headword": english_headword,
        "donor_form": donor_form,
        "english_skeleton": skel_en,
        "donor_skeleton": skel_do,
        "skeleton_edit_distance": dist,
        "skeleton_similarity": skeleton_similarity,
        "chronology_plausible": chronology_ok,
        "candidate_viable": chronology_ok and skeleton_similarity >= 0.60,
    }


def build_chronicling_america_search_url(
    term: str,
    baseline_year: int,
    start_year: int = 1770,
    page: int = 1,
) -> str:
    end_year = max(start_year, baseline_year - 1)
    params = urlencode({
        "proxtext": term,
        "dateFilterType": "yearRange",
        "date1": str(start_year),
        "date2": str(end_year),
        "ortext": "",
        "andtext": "",
        "phrasetext": "",
        " sequence": "",
        "format": "json",
        "page": str(page),
    })
    return f"https://chroniclingamerica.loc.gov/search/pages/results/?{params}"


def build_internet_archive_advanced_query(
    terms: Iterable[str],
    baseline_year: int,
    start_year: int = 1650,
) -> str:
    end_year = max(start_year, baseline_year - 1)
    quoted = " OR ".join(f'"{t}"' for t in terms)
    return f"({quoted}) AND mediatype:(texts) AND date:[{start_year}-01-01 TO {end_year}-12-31]"


def verify_certificate(
    cert: Dict[str, Any],
    targets_by_id: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Tuple[bool, List[str]]:
    errors: List[str] = []

    for field in REQUIRED_CERT_FIELDS:
        if field not in cert:
            errors.append(f"Missing required field: '{field}'")
    if errors:
        return False, errors

    status = cert["epistemic_status"]
    if status not in VALID_STATUSES:
        errors.append(f"Invalid epistemic_status '{status}'. Must be in {sorted(VALID_STATUSES)}.")

    baseline_year = cert["baseline_year"]
    attested_year = cert["attested_year"]
    if not isinstance(baseline_year, int) or not isinstance(attested_year, int):
        errors.append("baseline_year and attested_year must be integers.")
        return False, errors

    if targets_by_id and cert["target_id"] in targets_by_id:
        canonical_target = targets_by_id[cert["target_id"]]
        if canonical_target["headword"].lower() != str(cert["headword"]).lower():
            errors.append(
                f"Headword mismatch for {cert['target_id']}: "
                f"expected '{canonical_target['headword']}', got '{cert['headword']}'."
            )

    quote = str(cert.get("verbatim_quote", "")).strip()
    if status in {"CORPUS-TEXT-CANDIDATE", "PRIMARY-SCAN-VERIFIED"}:
        if len(quote) < 60:
            errors.append("verbatim_quote must be >= 60 chars to verify surrounding semantic context.")
        spelling = str(cert.get("attested_spelling", "")).strip().lower()
        normalized_quote = re.sub(r"-\s+", "", quote.lower())
        normalized_spelling = re.sub(r"-\s*", "", spelling)
        if not spelling or normalized_spelling not in normalized_quote:
            errors.append(
                f"attested_spelling '{spelling}' does not appear verbatim inside verbatim_quote."
            )

    if status == "PRIMARY-SCAN-VERIFIED":
        if cert.get("discovery_type") == "antedating" and not (attested_year < baseline_year):
            errors.append(
                f"Antedating requires attested_year ({attested_year}) < baseline_year ({baseline_year})."
            )
        if cert.get("semantic_sense_match") is not True:
            errors.append("PRIMARY-SCAN-VERIFIED requires semantic_sense_match == True.")
        if cert.get("proper_noun_or_homograph_ruled_out") is not True:
            errors.append("PRIMARY-SCAN-VERIFIED requires proper_noun_or_homograph_ruled_out == True.")
        if cert.get("scan_inspected") is not True:
            errors.append("PRIMARY-SCAN-VERIFIED requires scan_inspected == True.")
        if not str(cert.get("scan_evidence_filename") or "").strip():
            errors.append("PRIMARY-SCAN-VERIFIED requires non-empty scan_evidence_filename in evidence_scans/.")
        if cert.get("masthead_date_verified") is not True:
            errors.append(
                "PRIMARY-SCAN-VERIFIED requires masthead_date_verified == True (bound-serial misdating check)."
            )
        if cert.get("ocr_ghost_ruled_out") is not True:
            errors.append("PRIMARY-SCAN-VERIFIED requires ocr_ghost_ruled_out == True.")

    return len(errors) == 0, errors


def _run_self_tests() -> int:
    ocr_vars = generate_ocr_variants("shenanigan", max_edits=1)
    assert "slienanigan" in ocr_vars, "Expected 'h' -> 'li' OCR variant"
    rx = compile_dirty_ocr_regex("shenanigans")
    assert rx.search("full of slie-\n  nanigans and tricks"), "Regex must match dirty OCR + column wrap"

    em_phon = generate_phonetic_variants("have", era="early-modern")
    assert "haue" in em_phon, "Expected Early Modern medial v -> u ('haue')"
    em_unto = generate_phonetic_variants("unto", era="early-modern")
    assert "vnto" in em_unto, "Expected Early Modern initial u -> v ('vnto')"
    em_dog = generate_phonetic_variants("dog", era="early-modern")
    assert "dogge" in em_dog and "dogges" in generate_phonetic_variants("dogge", era="early-modern")
    macron_exp = expand_early_modern_abbreviations("iargonnẽt")
    assert "iargonnent" in macron_exp, f"Expected nasal tilde expansion, got {macron_exp}"
    em_rx_gib = compile_dirty_ocr_regex("gibberish", era="early-modern")
    assert em_rx_gib.search("a pedlars frenche or a gyberiſhe or any contrefait"), (
        "Early Modern regex must match Palsgrave 1530 'gyberiſhe'"
    )
    em_rx_stash = compile_dirty_ocr_regex("stash", era="early-modern")
    assert em_rx_stash.search("Miller, it is, ſtaſh, I am ſatisfied"), (
        "Early Modern regex must match 1794 Old Bailey double-long-s 'ſtaſh'"
    )

    contact = score_phonological_contact("phoney", "fawney", 1781, 1893)
    assert contact["english_skeleton"] == "PNW" and contact["donor_skeleton"] == "PWNW"
    assert contact["candidate_viable"] is True

    bad_cert = {
        "certificate_id": "CERT-TEST-001",
        "target_id": "TGT-001",
        "headword": "shenanigans",
        "epistemic_status": "PRIMARY-SCAN-VERIFIED",
        "discovery_type": "antedating",
        "baseline_year": 1855,
        "attested_year": 1848,
        "attested_spelling": "shenanigan",
        "source_publication": "Test Gazette",
        "source_archive": "Internet Archive",
        "source_url": "https://archive.org",
        "verbatim_quote": "This rascal tried every shenanigan known along the Sacramento wharf that autumn.",
        "semantic_sense_match": True,
        "proper_noun_or_homograph_ruled_out": True,
        "scan_inspected": True,
        "scan_evidence_filename": "evidence_scans/test_1848.png",
        "masthead_date_verified": False,
        "ocr_ghost_ruled_out": True,
        "auditor_notes": "Synthetic self-test.",
    }
    ok, errs = verify_certificate(bad_cert)
    assert not ok and any("masthead_date_verified" in e for e in errs), "Must reject unverified masthead"

    good_cert = dict(bad_cert, masthead_date_verified=True)
    ok_good, errs_good = verify_certificate(good_cert)
    assert ok_good and not errs_good, f"Expected valid certificate, got {errs_good}"

    print("ALL_SELF_TESTS_PASSED (Newsprint + Early Modern EEBO/blackletter OCR, phonetic skeleton, masthead gate)")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Etymology Lab OCR/Phonetic & Verification Harness")
    parser.add_argument("--self-test", action="store_true", help="Run deterministic unit self-tests")
    parser.add_argument("--variants", type=str, help="Print OCR + phonetic variants for a headword")
    parser.add_argument(
        "--era",
        type=str,
        choices=VALID_ERAS,
        default="newsprint",
        help="Typography/orthography profile: 'newsprint' (18th–20th c.), 'early-modern' (16th–17th c. EEBO/blackletter), or 'all'",
    )
    parser.add_argument("--verify", type=str, help="Validate a certificates JSON file")
    parser.add_argument("--targets", type=str, default="02_target_board.json", help="Path to target board JSON")
    args = parser.parse_args(argv)

    if args.self_test:
        return _run_self_tests()

    if args.variants:
        print(json.dumps({
            "headword": args.variants,
            "era": args.era,
            "ocr_variants": generate_ocr_variants(args.variants, era=args.era),
            "phonetic_variants": generate_phonetic_variants(args.variants, era=args.era),
            "dirty_ocr_regex": compile_dirty_ocr_regex(args.variants, era=args.era).pattern,
        }, indent=2, ensure_ascii=False))
        return 0

    if args.verify:
        targets_map: Dict[str, Dict[str, Any]] = {}
        tpath = Path(args.targets)
        if tpath.exists():
            tdata = json.loads(tpath.read_text(encoding="utf-8"))
            targets_map = {t["target_id"]: t for t in tdata.get("targets", [])}
        certs = json.loads(Path(args.verify).read_text(encoding="utf-8"))
        if isinstance(certs, dict):
            certs = certs.get("certificates", [certs])
        failures = 0
        for c in certs:
            ok, errs = verify_certificate(c, targets_map)
            if not ok:
                failures += 1
                print(f"[FAIL] {c.get('certificate_id')}: {errs}", file=sys.stderr)
        if failures:
            return 1
        print(f"ALL_CERTIFICATES_VALID ({len(certs)} checked)")
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
