CREATE TYPE "public"."upload_kind" AS ENUM('media', 'sensor_log', 'voice_note');--> statement-breakpoint
CREATE TABLE "uploads" (
	"blob_key" text PRIMARY KEY NOT NULL,
	"kind" "upload_kind" NOT NULL,
	"pseudonym_hash" text NOT NULL,
	"declared_sha256" text NOT NULL,
	"declared_byte_length" integer NOT NULL,
	"mime_type" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_by_report_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "uploads_pseudonym_idx" ON "uploads" USING btree ("pseudonym_hash");