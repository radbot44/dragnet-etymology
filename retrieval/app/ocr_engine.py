"""DRAgNEt OCR/phonetic variant search engine (RapidFuzz + FTS5) and optional local Tesseract OCR."""

from __future__ import annotations

import io
import logging
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

from PIL import Image
from rapidfuzz import fuzz

from .image_ops import encode_ocr_png, preprocess_image_for_ocr, segment_broadsheet_columns
from .models import OcrVariantMatch

logger = logging.getLogger("dragnet.retrieval.ocr")

# DRAgNEt historical newsprint OCR confusion table (matches research-system/ocr_phonetic_harness.py)
OCR_SUBS: Tuple[Tuple[str, str], ...] = (
    ("m", "rn"), ("m", "nn"), ("rn", "m"),
    ("h", "li"), ("h", "b"), ("d", "cl"), ("cl", "d"),
    ("w", "vv"), ("e", "c"), ("c", "e"),
    ("i", "l"), ("l", "i"), ("t", "l"),
    ("u", "n"), ("n", "u"), ("s", "f"), ("ss", "fs"),
    ("g", "q"), ("o", "a"),
)

PHONETIC_SUBS: Tuple[Tuple[str, str], ...] = (
    ("ph", "f"), ("f", "ph"), ("sh", "sch"), ("sh", "s"),
    ("ck", "k"), ("c", "k"), ("dg", "g"), ("j", "g"), ("g", "j"),
    ("oo", "o"), ("o", "oo"), ("oo", "ou"), ("oo", "u"), ("ee", "ea"), ("ee", "e"),
    ("ey", "y"), ("ey", "ie"), ("y", "ie"), ("y", "ey"), ("ie", "y"),
    ("in", "ing"), ("ing", "in"), ("wh", "w"), ("z", "s"), ("s", "z"),
    ("ll", "l"), ("l", "ll"), ("dd", "d"), ("mm", "m"),
    ("nn", "n"), ("gg", "g"), ("bb", "b"), ("pp", "p"), ("tt", "t"),
)

ARTICULATORY_CLASS: Dict[str, str] = {
    "p": "P", "b": "P", "f": "P", "v": "P",
    "t": "T", "d": "T",
    "s": "S", "z": "S", "c": "S", "j": "S",
    "k": "K", "g": "K", "q": "K", "x": "K", "h": "K",
    "m": "N", "n": "N",
    "l": "L", "r": "L",
    "w": "W", "y": "W",
}

UNSTRESSED_VOWELS = ("a", "e", "i", "o", "u")


def _apply_single_pass_subs(word: str, rules: Sequence[Tuple[str, str]]) -> Set[str]:
    out: Set[str] = set()
    lower = word.lower()
    for src, dst in rules:
        start = 0
        while True:
            idx = lower.find(src, start)
            if idx == -1:
                break
            cand = lower[:idx] + dst + lower[idx + len(src):]
            if len(cand) >= 3:
                out.add(cand)
            start = idx + 1
    return out


def generate_ocr_variants(word: str, cap: int = 80) -> List[str]:
    base = word.lower().strip()
    visited: Set[str] = {base}
    for v in _apply_single_pass_subs(base, OCR_SUBS):
        visited.add(v)
        if len(visited) >= cap:
            break
    return sorted(visited)[:cap]


def generate_phonetic_variants(word: str, cap: int = 80) -> List[str]:
    base = word.lower().strip()
    variants: Set[str] = {base}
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
    if base.endswith("e") and len(base) > 4:
        variants.add(base[:-1] + "ing")
        variants.add(base + "d")
    return sorted(variants)[:cap]


def consonant_skeleton(form: str) -> str:
    s = form.lower().strip()
    for dg, repl in (
        ("tch", "s"), ("sch", "s"), ("sh", "s"), ("ch", "s"),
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


def compile_dirty_ocr_regex(word: str) -> re.Pattern[str]:
    char_classes: Dict[str, str] = {
        "a": "[aou]", "b": "[bh]", "c": "[ce]", "d": "(?:d|cl)", "e": "[eco]",
        "f": "[fsſ]", "g": "[gq]", "h": "(?:h|li|b)", "i": "[il1!]", "l": "[li1t]",
        "m": "(?:m|rn|nn)", "n": "[nu]", "o": "[oa0]", "r": "[r]", "s": "[sfſz]",
        "t": "[tl]", "u": "[un]", "w": "(?:w|vv)", "y": "[yv]", "z": "[zs]",
    }
    clean = word.lower().strip()
    joiner = r"(?:-\s*\n\s*|\s*-?\s*)?"
    stem = clean
    terminal = ""
    if len(clean) >= 4 and (clean.endswith("ey") or clean.endswith("ie")):
        stem = clean[:-2]
        terminal = r"(?:[eco]?[yv]|[il1!][eco]s?)"
    elif len(clean) >= 3 and clean.endswith("y") and not re.search(r"[aeiou]y$", clean):
        stem = clean[:-1]
        terminal = r"(?:[eco]?[yv]|[il1!][eco]s?)"

    pieces: List[str] = []
    i = 0
    while i < len(stem):
        ch = stem[i]
        if ch == " ":
            pieces.append(r"\s+")
        elif ch == "-":
            pieces.append(r"[-\s]*")
        elif ch in ("o", "e") and i + 1 < len(stem) and stem[i + 1] == ch:
            cls = char_classes[ch]
            pieces.append(f"{cls}(?:{joiner}{cls})?")
            i += 2
            continue
        else:
            pieces.append(char_classes.get(ch, re.escape(ch)))
        i += 1
    if terminal:
        pieces.append(terminal)
    pattern = r"\b" + joiner.join(pieces) + r"(?:e?s)?\b"
    return re.compile(pattern, re.IGNORECASE)


def build_variant_set(headword: str, extra_variants: Optional[Iterable[str]] = None) -> List[str]:
    base = headword.lower().strip()
    all_vars: Set[str] = {base}
    all_vars.update(generate_ocr_variants(base, cap=80))
    all_vars.update(generate_phonetic_variants(base, cap=80))
    if extra_variants:
        for ev in extra_variants:
            cleaned = ev.lower().strip()
            if len(cleaned) >= 2:
                all_vars.add(cleaned)
    return sorted(all_vars)


def _extract_snippet(text: str, start: int, end: int, context_chars: int) -> str:
    lo = max(0, start - context_chars)
    hi = min(len(text), end + context_chars)
    snippet = text[lo:hi].replace("\r\n", "\n").replace("\n", " ")
    snippet = re.sub(r"\s+", " ", snippet).strip()
    if lo > 0:
        snippet = "..." + snippet
    if hi < len(text):
        snippet = snippet + "..."
    return snippet


def search_ocr_text_for_variants(
    *,
    doc: Dict[str, object],
    headword: str,
    variants: List[str],
    dirty_regex: re.Pattern[str],
    fuzzy_threshold: int = 82,
    context_chars: int = 120,
    max_hits_per_doc: int = 15,
) -> List[OcrVariantMatch]:
    """Search a single OCR document with exact, variant-list, dirty-OCR regex, and RapidFuzz matching."""
    text = str(doc.get("text_content") or "")
    if not text:
        return []

    base_lower = headword.lower().strip()
    variant_set = set(variants)
    seen_spans: Set[Tuple[int, int]] = set()
    matches: List[OcrVariantMatch] = []

    def _add(start: int, end: int, matched: str, method: str, band: str) -> None:
        key = (start, end)
        if key in seen_spans or len(matches) >= max_hits_per_doc:
            return
        seen_spans.add(key)
        matches.append(
            OcrVariantMatch(
                ocr_id=str(doc["ocr_id"]),
                artifact_id=str(doc["artifact_id"]) if doc.get("artifact_id") else None,
                provider=str(doc["provider"]),
                item_id=str(doc["item_id"]),
                page_number=int(doc["page_number"]) if doc.get("page_number") is not None else None,
                original_source_url=str(doc["original_source_url"]),
                catalog_date=str(doc["catalog_date"]) if doc.get("catalog_date") else None,
                matched_text=matched,
                match_method=method,  # type: ignore[arg-type]
                similarity_band=band,  # type: ignore[arg-type]
                char_offset=start,
                context_snippet=_extract_snippet(text, start, end, context_chars),
            )
        )

    # 1. Dirty-OCR regex (catches exact, line-wrapped, and broken-type hits)
    for m in dirty_regex.finditer(text):
        raw_match = m.group(0)
        norm = re.sub(r"-\s*\n\s*|\s+", "", raw_match).lower()
        if norm == base_lower:
            _add(m.start(), m.end(), raw_match, "exact", "exact")
        elif norm in variant_set:
            _add(m.start(), m.end(), raw_match, "variant_list", "high")
        else:
            _add(m.start(), m.end(), raw_match, "dirty_ocr_regex", "high")
        if len(matches) >= max_hits_per_doc:
            return matches

    # 2. Single-token / n-gram RapidFuzz pass for remaining OCR/phonetic distortions
    is_phrase = " " in base_lower
    if not is_phrase:
        target_len = len(base_lower)
        min_len = max(3, target_len - 2)
        max_len = target_len + 3
        for tok in re.finditer(r"[A-Za-zſ]{3,32}", text):
            w = tok.group(0)
            if not (min_len <= len(w) <= max_len):
                continue
            wl = w.lower().replace("ſ", "s")
            if wl in variant_set:
                _add(tok.start(), tok.end(), w, "variant_list", "high")
                continue
            score = fuzz.ratio(base_lower, wl)
            if score >= fuzzy_threshold:
                band = "high" if score >= 90 else "moderate"
                _add(tok.start(), tok.end(), w, "rapidfuzz", band)
            if len(matches) >= max_hits_per_doc:
                break
    else:
        # Phrase window fuzzy scan
        words = list(re.finditer(r"\S+", text))
        n_terms = len(base_lower.split())
        for idx in range(0, max(0, len(words) - n_terms + 1)):
            start = words[idx].start()
            end = words[idx + n_terms - 1].end()
            window = re.sub(r"\s+", " ", text[start:end]).strip()
            score = fuzz.ratio(base_lower, window.lower())
            if score >= fuzzy_threshold:
                band = "exact" if score >= 99 else ("high" if score >= 90 else "moderate")
                _add(start, end, window, "rapidfuzz", band)
            if len(matches) >= max_hits_per_doc:
                break

    return matches


# ---------------------------------------------------------------------------
# Optional Local Tesseract OCR (deterministic subprocess, no shell=True)
# ---------------------------------------------------------------------------

def resolve_tesseract_binary(configured_path: Optional[str] = None) -> Optional[str]:
    if configured_path:
        p = Path(configured_path)
        if p.is_file():
            return str(p)
    found = shutil.which("tesseract")
    if found:
        return found
    # Common Windows install location
    win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if win_default.is_file():
        return str(win_default)
    return None


@dataclass
class TesseractOcrResult:
    text: str
    invoked: bool = False
    exit_code: Optional[int] = None
    stderr: Optional[str] = None
    psm_used: Optional[int] = None
    ocr_mode_used: str = "single_column"
    columns_segmented: int = 1
    preprocessing_applied: List[str] = field(default_factory=list)
    source_image_width: Optional[int] = None
    source_image_height: Optional[int] = None
    failure_reason: Optional[str] = None


def _invoke_tesseract_on_png(
    exe: str,
    png_bytes: bytes,
    *,
    psm: int,
    timeout_seconds: float,
) -> Tuple[str, Optional[int], str, Optional[str]]:
    with tempfile.TemporaryDirectory(prefix="dragnet_ocr_") as td:
        img_path = Path(td) / "page.png"
        img_path.write_bytes(png_bytes)
        try:
            proc = subprocess.run(
                [exe, str(img_path), "stdout", "--oem", "1", "--psm", str(psm), "-l", "eng"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout_seconds,
                check=False,
            )
            stderr_clean = (proc.stderr or "").strip()[:500]
            if proc.returncode != 0:
                return "", proc.returncode, stderr_clean, f"Tesseract exited with code {proc.returncode}: {stderr_clean}"
            return proc.stdout or "", proc.returncode, stderr_clean, None
        except subprocess.TimeoutExpired:
            return "", None, "", f"Local Tesseract OCR timed out after {timeout_seconds:.1f}s (psm={psm})."
        except OSError as exc:
            return "", None, "", f"Failed to invoke local Tesseract OCR: {exc}"


def run_local_tesseract_ocr(
    image_bytes: bytes,
    *,
    configured_path: Optional[str] = None,
    timeout_seconds: float = 45.0,
    ocr_mode: str = "auto",
    tesseract_psm: Optional[int] = None,
    preprocess: bool = True,
) -> TesseractOcrResult:
    """Run deterministic local Tesseract OCR with preprocessing, column segmentation, and full diagnostics."""
    exe = resolve_tesseract_binary(configured_path)
    if not exe:
        return TesseractOcrResult(
            text="",
            invoked=False,
            failure_reason="Local Tesseract binary not found on host.",
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as opened:
            opened.load()
            img = opened.convert("RGB")
    except Exception as exc:
        return TesseractOcrResult(
            text="",
            invoked=False,
            failure_reason=f"Could not decode image for local OCR: {exc}",
        )

    src_w, src_h = img.size
    steps: List[str] = []
    work_img: Image.Image = img
    if preprocess:
        work_img, steps = preprocess_image_for_ocr(img)

    # Decide single-column vs multi-column broadsheet segmentation using width + broadsheet aspect ratio (>= 0.70)
    # Single-column book pages are narrower (aspect ~0.58-0.65); 19th-c. broadsheets are wider (aspect ~0.75-0.85).
    aspect_ratio = src_w / float(max(src_h, 1))
    use_multi = ocr_mode == "multi_column" or (ocr_mode == "auto" and src_w >= 2500 and aspect_ratio >= 0.70)

    if use_multi:
        strips = segment_broadsheet_columns(work_img, num_strips=0, overlap_ratio=0.04)
        psm = tesseract_psm or 6  # PSM 6: uniform block of text per segmented column strip
        per_strip_timeout = max(10.0, timeout_seconds / max(1, len(strips)) * 1.5)
        col_texts: List[str] = []
        last_rc: Optional[int] = None
        stderr_notes: List[str] = []
        for idx, (_l, _r, strip_img) in enumerate(strips, start=1):
            png = encode_ocr_png(strip_img, dpi=300)
            txt, rc, err, fail = _invoke_tesseract_on_png(exe, png, psm=psm, timeout_seconds=per_strip_timeout)
            last_rc = rc
            if err:
                stderr_notes.append(f"col{idx}: {err[:120]}")
            if fail:
                stderr_notes.append(f"col{idx}: {fail[:120]}")
            if txt.strip():
                col_texts.append(f"--- [Column {idx}/{len(strips)}] ---\n{txt.strip()}")

        combined = "\n\n".join(col_texts)
        failure = None if combined.strip() else (
            "; ".join(stderr_notes[:3]) or "Tesseract returned 0 characters across all segmented columns."
        )
        return TesseractOcrResult(
            text=combined,
            invoked=True,
            exit_code=last_rc,
            stderr="; ".join(stderr_notes[:3]) or None,
            psm_used=psm,
            ocr_mode_used="multi_column",
            columns_segmented=len(strips),
            preprocessing_applied=steps,
            source_image_width=src_w,
            source_image_height=src_h,
            failure_reason=failure,
        )

    # Single-column / book page OCR
    psm = tesseract_psm or 3
    png = encode_ocr_png(work_img, dpi=300)
    txt, rc, err, fail = _invoke_tesseract_on_png(exe, png, psm=psm, timeout_seconds=timeout_seconds)

    # If default PSM 3 returns 0 characters on a valid image, retry once with PSM 6 (uniform text block)
    if not txt.strip() and tesseract_psm is None and fail is None:
        txt2, rc2, err2, fail2 = _invoke_tesseract_on_png(exe, png, psm=6, timeout_seconds=timeout_seconds)
        if txt2.strip():
            txt, rc, err, fail, psm = txt2, rc2, err2, fail2, 6

    failure = fail or (None if txt.strip() else "Tesseract exited 0 but returned 0 characters.")
    return TesseractOcrResult(
        text=txt,
        invoked=True,
        exit_code=rc,
        stderr=err or None,
        psm_used=psm,
        ocr_mode_used="single_column",
        columns_segmented=1,
        preprocessing_applied=steps,
        source_image_width=src_w,
        source_image_height=src_h,
        failure_reason=failure,
    )
