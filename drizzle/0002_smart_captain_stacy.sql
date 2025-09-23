CREATE TYPE "public"."reaction" AS ENUM('like', 'dislike');--> statement-breakpoint
CREATE TABLE "video_reactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_part_id" integer NOT NULL,
	"client_id" varchar(128) NOT NULL,
	"reaction" "reaction" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_reactions" ADD CONSTRAINT "video_reactions_video_part_id_video_parts_id_fk" FOREIGN KEY ("video_part_id") REFERENCES "public"."video_parts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_video_reactions_part_client" ON "video_reactions" USING btree ("video_part_id","client_id");--> statement-breakpoint
CREATE INDEX "idx_video_reactions_part" ON "video_reactions" USING btree ("video_part_id");