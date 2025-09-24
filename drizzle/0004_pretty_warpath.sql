ALTER TABLE "video_pages" ADD COLUMN "is_extracted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video_pages" ADD COLUMN "viewed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video_pages" ADD COLUMN "page_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_video_pages_is_extracted" ON "video_pages" USING btree ("is_extracted");--> statement-breakpoint
CREATE INDEX "idx_video_pages_viewed" ON "video_pages" USING btree ("viewed");--> statement-breakpoint
CREATE INDEX "idx_video_pages_page_number" ON "video_pages" USING btree ("page_number");