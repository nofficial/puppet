ALTER TABLE "video_pages" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_video_pages_deleted_at" ON "video_pages" USING btree ("deleted_at");