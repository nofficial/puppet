CREATE TYPE "public"."video_part_status" AS ENUM('pending', 'in_progress', 'completed', 'failed');--> statement-breakpoint
ALTER TABLE "video_parts" ADD COLUMN "status" "video_part_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "video_parts" ADD COLUMN "error_message" text;--> statement-breakpoint
ALTER TABLE "video_parts" ADD COLUMN "downloaded_path" text;--> statement-breakpoint
ALTER TABLE "video_parts" ADD COLUMN "downloaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_parts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_video_parts_status" ON "video_parts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_video_parts_created_at" ON "video_parts" USING btree ("created_at");