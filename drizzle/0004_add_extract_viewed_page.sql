-- Add flags and page number to video_pages
ALTER TABLE "video_pages"
  ADD COLUMN IF NOT EXISTS "is_extracted" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "viewed" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "page_number" integer NOT NULL DEFAULT 1;

-- Already added earlier, but keep safe guard to ensure it's present
ALTER TABLE "video_pages"
  ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz;

-- Indexes for new columns
CREATE INDEX IF NOT EXISTS "idx_video_pages_is_extracted" ON "video_pages" ("is_extracted");
CREATE INDEX IF NOT EXISTS "idx_video_pages_viewed" ON "video_pages" ("viewed");
CREATE INDEX IF NOT EXISTS "idx_video_pages_page_number" ON "video_pages" ("page_number");
CREATE INDEX IF NOT EXISTS "idx_video_pages_deleted_at" ON "video_pages" ("deleted_at");
