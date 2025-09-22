CREATE TYPE "public"."provider" AS ENUM('luluvid', 'streama2z', 'unknown');--> statement-breakpoint
CREATE TABLE "categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" varchar(256) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subcategories" (
	"id" serial PRIMARY KEY NOT NULL,
	"category_id" integer NOT NULL,
	"title" varchar(256) NOT NULL,
	"external_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"subcategory_id" integer NOT NULL,
	"title" varchar(512) NOT NULL,
	"external_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_parts" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_page_id" integer NOT NULL,
	"provider" "provider" DEFAULT 'unknown' NOT NULL,
	"url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subcategories" ADD CONSTRAINT "subcategories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_pages" ADD CONSTRAINT "video_pages_subcategory_id_subcategories_id_fk" FOREIGN KEY ("subcategory_id") REFERENCES "public"."subcategories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_parts" ADD CONSTRAINT "video_parts_video_page_id_video_pages_id_fk" FOREIGN KEY ("video_page_id") REFERENCES "public"."video_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_categories_title" ON "categories" USING btree ("title");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subcategories_external_url" ON "subcategories" USING btree ("external_url");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_video_pages_external_url" ON "video_pages" USING btree ("external_url");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_video_parts_page_url" ON "video_parts" USING btree ("video_page_id","url");