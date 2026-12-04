-- This initializes an existing database; it never drops tables or records.
BEGIN;

CREATE TABLE IF NOT EXISTS projects (
  project_id UUID PRIMARY KEY,
  reference_link TEXT NOT NULL DEFAULT '',
  editing_prompt TEXT NOT NULL DEFAULT '',
  duration INTEGER NOT NULL CHECK (duration > 0),
  status VARCHAR(50) NOT NULL DEFAULT 'AWAITING_UPLOAD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clips (
  clip_id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name TEXT,
  storage_path TEXT,
  file_size BIGINT CHECK (file_size >= 0),
  mime_type VARCHAR(100),
  clip_order INTEGER NOT NULL CHECK (clip_order > 0),
  upload_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, clip_order)
);

-- The UNIQUE constraint already indexes (project_id, clip_order), covering
-- project lookups and clip ordering. A separate project_id index is redundant.
COMMIT;
