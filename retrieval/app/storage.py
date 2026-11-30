"""Persistent SQLite (WAL + FTS5) metadata/OCR store and bounded disk cache."""

from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .models import ProvenanceRecord
from .security import validate_artifact_id

logger = logging.getLogger("dragnet.retrieval.storage")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


SCHEMA_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS artifacts (
    artifact_id TEXT PRIMARY KEY,
    cache_key TEXT UNIQUE,
    kind TEXT NOT NULL, -- 'page_image', 'crop_image', 'source_pdf'
    provider TEXT NOT NULL,
    item_id TEXT NOT NULL,
    page_number INTEGER,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    content_sha256 TEXT NOT NULL,
    width INTEGER,
    height INTEGER,
    native_width INTEGER,
    native_height INTEGER,
    native_artifact_id TEXT,
    total_pages INTEGER,
    extracted_from_pdf INTEGER NOT NULL DEFAULT 0,
    parent_artifact_id TEXT,
    provenance_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_accessed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artifacts_lru ON artifacts (last_accessed_at ASC);
CREATE INDEX IF NOT EXISTS idx_artifacts_item ON artifacts (provider, item_id, page_number);

CREATE TABLE IF NOT EXISTS ocr_documents (
    ocr_id TEXT PRIMARY KEY,
    artifact_id TEXT,
    provider TEXT NOT NULL,
    item_id TEXT NOT NULL,
    page_number INTEGER,
    ocr_source TEXT NOT NULL,
    original_source_url TEXT NOT NULL,
    catalog_date TEXT,
    provenance_json TEXT NOT NULL,
    text_content TEXT NOT NULL,
    char_count INTEGER NOT NULL,
    word_count INTEGER NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ocr_artifact ON ocr_documents (artifact_id);
CREATE INDEX IF NOT EXISTS idx_ocr_item ON ocr_documents (provider, item_id, page_number);

CREATE VIRTUAL TABLE IF NOT EXISTS ocr_fts USING fts5(
    ocr_id UNINDEXED,
    provider UNINDEXED,
    item_id UNINDEXED,
    text_content,
    tokenize = 'unicode61'
);

CREATE TABLE IF NOT EXISTS retrieval_jobs (
    job_id TEXT PRIMARY KEY,
    operation TEXT NOT NULL,
    provider TEXT,
    status TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL,
    finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_created ON retrieval_jobs (created_at DESC);

CREATE TABLE IF NOT EXISTS source_access_requests (
    request_id TEXT PRIMARY KEY,
    publication TEXT NOT NULL,
    date_text TEXT NOT NULL,
    page_reference TEXT,
    headword TEXT,
    provider_attempted TEXT,
    source_url TEXT,
    access_barrier TEXT NOT NULL,
    reason TEXT NOT NULL,
    requested_by TEXT,
    status TEXT NOT NULL DEFAULT 'recorded_for_human_retrieval',
    created_at TEXT NOT NULL
);
"""


class RetrievalStorage:
    """Thread-safe SQLite + FTS5 + bounded local disk cache."""

    def __init__(self, db_path: Path, artifacts_dir: Path, max_cache_bytes: int) -> None:
        self._db_path = db_path
        self._artifacts_dir = artifacts_dir
        self._max_cache_bytes = max(1_048_576, int(max_cache_bytes))
        self._lock = threading.RLock()
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._artifacts_dir.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self._db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(SCHEMA_SQL)
        self._migrate_schema()
        self._conn.commit()

    def _migrate_schema(self) -> None:
        """Idempotently add new columns to existing SQLite databases."""
        cols = {
            row["name"]
            for row in self._conn.execute("PRAGMA table_info(artifacts)").fetchall()
        }
        for col_name, col_type in (
            ("native_width", "INTEGER"),
            ("native_height", "INTEGER"),
            ("native_artifact_id", "TEXT"),
        ):
            if col_name not in cols:
                self._conn.execute(f"ALTER TABLE artifacts ADD COLUMN {col_name} {col_type}")
        # Clean up any legacy empty/unavailable OCR documents so retries succeed
        self._conn.execute(
            "DELETE FROM ocr_documents WHERE char_count = 0 OR ocr_source = 'unavailable' OR TRIM(text_content) = ''"
        )

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _ext_for_mime(self, mime_type: str) -> str:
        mapping = {
            "image/webp": ".webp",
            "image/png": ".png",
            "image/jpeg": ".jpg",
            "application/pdf": ".pdf",
        }
        return mapping.get(mime_type.lower(), ".bin")

    def compute_cache_key(self, *parts: Any) -> str:
        raw = "|".join("" if p is None else str(p) for p in parts)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]

    def get_artifact_by_cache_key(self, cache_key: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM artifacts WHERE cache_key = ?", (cache_key,)
            ).fetchone()
            if not row:
                return None
            file_path = self._artifacts_dir / row["file_name"]
            if not file_path.is_file():
                self._conn.execute("DELETE FROM artifacts WHERE artifact_id = ?", (row["artifact_id"],))
                self._conn.commit()
                return None
            now = utc_now_iso()
            self._conn.execute(
                "UPDATE artifacts SET last_accessed_at = ? WHERE artifact_id = ?",
                (now, row["artifact_id"]),
            )
            self._conn.commit()
            return self._row_to_artifact_dict(row)

    def get_artifact(self, artifact_id: str) -> Optional[Dict[str, Any]]:
        clean_id = validate_artifact_id(artifact_id)
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM artifacts WHERE artifact_id = ?", (clean_id,)
            ).fetchone()
            if not row:
                return None
            file_path = self._artifacts_dir / row["file_name"]
            if not file_path.is_file():
                return None
            now = utc_now_iso()
            self._conn.execute(
                "UPDATE artifacts SET last_accessed_at = ? WHERE artifact_id = ?",
                (now, clean_id),
            )
            self._conn.commit()
            return self._row_to_artifact_dict(row)

    def read_artifact_bytes(self, artifact_id: str) -> Optional[Tuple[bytes, Dict[str, Any]]]:
        meta = self.get_artifact(artifact_id)
        if not meta:
            return None
        file_path = self._artifacts_dir / meta["file_name"]
        if not file_path.is_file():
            return None
        return file_path.read_bytes(), meta

    def put_artifact(
        self,
        *,
        cache_key: Optional[str],
        kind: str,
        provider: str,
        item_id: str,
        page_number: Optional[int],
        mime_type: str,
        data: bytes,
        provenance: ProvenanceRecord,
        width: Optional[int] = None,
        height: Optional[int] = None,
        native_width: Optional[int] = None,
        native_height: Optional[int] = None,
        native_artifact_id: Optional[str] = None,
        total_pages: Optional[int] = None,
        extracted_from_pdf: bool = False,
        parent_artifact_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        content_sha256 = hashlib.sha256(data).hexdigest()
        artifact_id = hashlib.sha256(
            f"{kind}:{provider}:{item_id}:{page_number}:{content_sha256}:{cache_key or uuid.uuid4().hex}".encode("utf-8")
        ).hexdigest()[:24]
        ext = self._ext_for_mime(mime_type)
        file_name = f"{artifact_id}{ext}"
        file_path = self._artifacts_dir / file_name
        now = utc_now_iso()

        prov_copy = provenance.model_copy(
            update={
                "content_sha256": content_sha256,
                "mime_type": mime_type,
                "byte_size": len(data),
            }
        )

        with self._lock:
            file_path.write_bytes(data)
            self._conn.execute(
                """
                INSERT OR REPLACE INTO artifacts (
                    artifact_id, cache_key, kind, provider, item_id, page_number,
                    file_name, mime_type, byte_size, content_sha256, width, height,
                    native_width, native_height, native_artifact_id,
                    total_pages, extracted_from_pdf, parent_artifact_id, provenance_json,
                    created_at, last_accessed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    artifact_id,
                    cache_key,
                    kind,
                    provider,
                    item_id,
                    page_number,
                    file_name,
                    mime_type,
                    len(data),
                    content_sha256,
                    width,
                    height,
                    native_width,
                    native_height,
                    native_artifact_id,
                    total_pages,
                    1 if extracted_from_pdf else 0,
                    parent_artifact_id,
                    prov_copy.model_dump_json(),
                    now,
                    now,
                ),
            )
            self._conn.commit()
            protect = {artifact_id}
            if native_artifact_id:
                protect.add(native_artifact_id)
            self._evict_if_over_limit(protect_ids=protect)
            row = self._conn.execute(
                "SELECT * FROM artifacts WHERE artifact_id = ?", (artifact_id,)
            ).fetchone()
            return self._row_to_artifact_dict(row)

    def _evict_if_over_limit(self, protect_ids: Optional[set[str]] = None) -> int:
        protect = protect_ids or set()
        total = self.get_cache_bytes_used()
        evicted = 0
        if total <= self._max_cache_bytes:
            return 0
        rows = self._conn.execute(
            "SELECT artifact_id, file_name, byte_size FROM artifacts ORDER BY last_accessed_at ASC"
        ).fetchall()
        for row in rows:
            if total <= self._max_cache_bytes:
                break
            aid = row["artifact_id"]
            if aid in protect:
                continue
            fpath = self._artifacts_dir / row["file_name"]
            try:
                if fpath.is_file():
                    fpath.unlink()
            except OSError as exc:
                logger.warning("Failed to unlink evicted cache file %s: %s", fpath, exc)
            self._conn.execute("DELETE FROM artifacts WHERE artifact_id = ?", (aid,))
            total -= int(row["byte_size"] or 0)
            evicted += 1
        if evicted:
            self._conn.commit()
            logger.info("Evicted %d LRU cached artifacts to enforce max_cache_bytes=%d", evicted, self._max_cache_bytes)
        return evicted

    def _row_to_artifact_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        d = dict(row)
        d["provenance"] = ProvenanceRecord.model_validate_json(d.pop("provenance_json"))
        d["extracted_from_pdf"] = bool(d["extracted_from_pdf"])
        return d

    # ------------------------------------------------------------------
    # OCR storage & FTS5 indexing
    # ------------------------------------------------------------------

    def save_ocr_document(
        self,
        *,
        artifact_id: Optional[str],
        provider: str,
        item_id: str,
        page_number: Optional[int],
        ocr_source: str,
        provenance: ProvenanceRecord,
        text_content: str,
    ) -> Optional[str]:
        """Persist non-empty OCR text into SQLite and FTS5. Never caches empty or failed OCR."""
        if ocr_source == "unavailable" or not text_content or not text_content.strip():
            return None
        ocr_id = hashlib.sha256(
            f"ocr:{provider}:{item_id}:{page_number}:{ocr_source}:{artifact_id or ''}".encode("utf-8")
        ).hexdigest()[:24]
        now = utc_now_iso()
        words = len(text_content.split())
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO ocr_documents (
                    ocr_id, artifact_id, provider, item_id, page_number, ocr_source,
                    original_source_url, catalog_date, provenance_json, text_content,
                    char_count, word_count, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ocr_id,
                    artifact_id,
                    provider,
                    item_id,
                    page_number,
                    ocr_source,
                    provenance.original_source_url,
                    provenance.catalog_date,
                    provenance.model_dump_json(),
                    text_content,
                    len(text_content),
                    words,
                    now,
                ),
            )
            self._conn.execute("DELETE FROM ocr_fts WHERE ocr_id = ?", (ocr_id,))
            self._conn.execute(
                "INSERT INTO ocr_fts (ocr_id, provider, item_id, text_content) VALUES (?, ?, ?, ?)",
                (ocr_id, provider, item_id, text_content),
            )
            self._conn.commit()
        return ocr_id

    def delete_ocr_for_artifact(self, artifact_id: str) -> None:
        with self._lock:
            rows = self._conn.execute(
                "SELECT ocr_id FROM ocr_documents WHERE artifact_id = ?", (artifact_id,)
            ).fetchall()
            for r in rows:
                self._conn.execute("DELETE FROM ocr_fts WHERE ocr_id = ?", (r["ocr_id"],))
            self._conn.execute("DELETE FROM ocr_documents WHERE artifact_id = ?", (artifact_id,))
            self._conn.commit()

    def get_ocr_for_artifact(self, artifact_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                """
                SELECT * FROM ocr_documents
                WHERE artifact_id = ? AND char_count > 0 AND ocr_source != 'unavailable'
                ORDER BY created_at DESC LIMIT 1
                """,
                (artifact_id,),
            ).fetchone()
            return self._row_to_ocr_dict(row) if row else None

    def list_ocr_documents(
        self,
        *,
        ocr_id: Optional[str] = None,
        artifact_id: Optional[str] = None,
        provider: Optional[str] = None,
        limit: int = 200,
    ) -> List[Dict[str, Any]]:
        clauses = []
        params: List[Any] = []
        if ocr_id:
            clauses.append("ocr_id = ?")
            params.append(ocr_id)
        if artifact_id:
            clauses.append("artifact_id = ?")
            params.append(artifact_id)
        if provider:
            clauses.append("provider = ?")
            params.append(provider)
        where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
        sql = f"SELECT * FROM ocr_documents{where} ORDER BY created_at DESC LIMIT ?"
        params.append(limit)
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [self._row_to_ocr_dict(r) for r in rows]

    def fts_candidate_ocr_ids(self, terms: List[str], limit: int = 100) -> set[str]:
        safe_terms = [t.replace('"', "").strip() for t in terms if len(t.strip()) >= 2]
        if not safe_terms:
            return set()
        match_expr = " OR ".join(f'"{t}"' for t in safe_terms[:40])
        with self._lock:
            try:
                rows = self._conn.execute(
                    "SELECT ocr_id FROM ocr_fts WHERE ocr_fts MATCH ? LIMIT ?",
                    (match_expr, limit),
                ).fetchall()
                return {str(r["ocr_id"]) for r in rows}
            except sqlite3.OperationalError:
                return set()

    def _row_to_ocr_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        d = dict(row)
        d["provenance"] = ProvenanceRecord.model_validate_json(d.pop("provenance_json"))
        return d

    # ------------------------------------------------------------------
    # Jobs & source_access_requests
    # ------------------------------------------------------------------

    def record_job_start(self, operation: str, provider: Optional[str] = None, detail: Optional[str] = None) -> str:
        job_id = f"job_{uuid.uuid4().hex[:12]}"
        with self._lock:
            self._conn.execute(
                "INSERT INTO retrieval_jobs (job_id, operation, provider, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (job_id, operation, provider, "running", detail, utc_now_iso()),
            )
            self._conn.commit()
        return job_id

    def record_job_finish(self, job_id: str, status: str, detail: Optional[str] = None) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE retrieval_jobs SET status = ?, detail = ?, finished_at = ? WHERE job_id = ?",
                (status, detail, utc_now_iso(), job_id),
            )
            self._conn.commit()

    def recent_jobs(self, limit: int = 20) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT job_id, operation, provider, status, detail, created_at, finished_at FROM retrieval_jobs ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def create_source_access_request(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        req_id = f"sar_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO source_access_requests (
                    request_id, publication, date_text, page_reference, headword,
                    provider_attempted, source_url, access_barrier, reason,
                    requested_by, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded_for_human_retrieval', ?)
                """,
                (
                    req_id,
                    payload["publication"],
                    payload["date_text"],
                    payload.get("page_reference"),
                    payload.get("headword"),
                    payload.get("provider_attempted"),
                    payload.get("source_url"),
                    payload["access_barrier"],
                    payload["reason"],
                    payload.get("requested_by"),
                    now,
                ),
            )
            self._conn.commit()
        return {
            "request_id": req_id,
            "created_at": now,
            "status": "recorded_for_human_retrieval",
        }

    def list_source_access_requests(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM source_access_requests ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Metrics
    # ------------------------------------------------------------------

    def get_cache_bytes_used(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COALESCE(SUM(byte_size), 0) AS total FROM artifacts").fetchone()
            return int(row["total"] or 0)

    def get_counts(self) -> Dict[str, int]:
        with self._lock:
            a = self._conn.execute("SELECT COUNT(*) AS c FROM artifacts").fetchone()["c"]
            o = self._conn.execute("SELECT COUNT(*) AS c FROM ocr_documents").fetchone()["c"]
            s = self._conn.execute("SELECT COUNT(*) AS c FROM source_access_requests").fetchone()["c"]
            return {
                "cached_artifacts_count": int(a),
                "indexed_ocr_documents": int(o),
                "pending_source_access_requests": int(s),
            }
