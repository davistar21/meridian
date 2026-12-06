CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text NOT NULL,
	"rejection_reason" text,
	"pseudonym" text NOT NULL,
	"pseudonym_signature" text NOT NULL,
	"pseudonym_hash" text NOT NULL,
	"issuer_key_id" text NOT NULL,
	"ward_id" uuid NOT NULL,
	"election_date" date NOT NULL,
	"place_id" uuid NOT NULL,
	"device_thumbprint" text NOT NULL,
	"signed_manifest" jsonb NOT NULL,
	"media_blob_key" text NOT NULL,
	"sensor_log_blob_key" text NOT NULL,
	"voice_note_blob_key" text,
	"note_text" text,
	"duress" boolean DEFAULT false NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verify_media_job_id" uuid,
	"analyse_report_job_id" uuid
);
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_issuer_key_id_issuer_keys_id_fk" FOREIGN KEY ("issuer_key_id") REFERENCES "public"."issuer_keys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_ward_id_wards_id_fk" FOREIGN KEY ("ward_id") REFERENCES "public"."wards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_pseudonym_idx" ON "reports" USING btree ("pseudonym_hash");--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" USING btree ("status");