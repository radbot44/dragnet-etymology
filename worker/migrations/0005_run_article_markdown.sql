-- Existing databases only. New databases use worker/schema.sql.
ALTER TABLE runs ADD COLUMN article_markdown TEXT;
