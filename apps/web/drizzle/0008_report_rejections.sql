CREATE TABLE "report_rejections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reason" text NOT NULL,
	"detail" text,
	"pseudonym_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "report_rejections_pseudonym_idx" ON "report_rejections" USING btree ("pseudonym_hash");