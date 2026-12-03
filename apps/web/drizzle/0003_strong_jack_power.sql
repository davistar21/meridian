CREATE TYPE "public"."incident_status" AS ENUM('open', 'confirmed', 'escalated', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."incident_type" AS ENUM('late_opening', 'bvas_failure', 'over_voting', 'ballot_snatching', 'violence_intimidation', 'vote_buying', 'prefilled_result_sheet', 'collation_disruption', 'declaration_under_duress', 'other');--> statement-breakpoint
CREATE TYPE "public"."review_action" AS ENUM('confirm', 'correct', 'escalate', 'dismiss');--> statement-breakpoint
CREATE TABLE "incident_reports" (
	"report_id" uuid PRIMARY KEY NOT NULL,
	"incident_id" uuid NOT NULL,
	"pseudonym_hash" text NOT NULL,
	"device_thumbprint" text NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"ward_id" uuid NOT NULL,
	"point" geometry(Point, 4326),
	"accuracy_m" real,
	"status" text NOT NULL,
	"capture_type" text NOT NULL,
	"observer_type" text,
	"classifier" jsonb,
	"liveness" jsonb,
	"duress" boolean DEFAULT false NOT NULL,
	"media_blob_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" "incident_status" DEFAULT 'open' NOT NULL,
	"type" "incident_type" NOT NULL,
	"type_confirmed" boolean DEFAULT false NOT NULL,
	"ward_id" uuid NOT NULL,
	"point" geometry(Point, 4326),
	"accuracy_m" real,
	"first_report_at" timestamp with time zone NOT NULL,
	"last_report_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"by_user_id" uuid NOT NULL,
	"action" "review_action" NOT NULL,
	"type" "incident_type",
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_ward_id_wards_id_fk" FOREIGN KEY ("ward_id") REFERENCES "public"."wards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_ward_id_wards_id_fk" FOREIGN KEY ("ward_id") REFERENCES "public"."wards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_reports_incident_id_idx" ON "incident_reports" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "incident_reports_pseudonym_idx" ON "incident_reports" USING btree ("incident_id","pseudonym_hash");--> statement-breakpoint
CREATE INDEX "incident_reports_device_idx" ON "incident_reports" USING btree ("incident_id","device_thumbprint");--> statement-breakpoint
CREATE INDEX "incidents_status_last_report_idx" ON "incidents" USING btree ("status","last_report_at");--> statement-breakpoint
CREATE INDEX "incidents_ward_id_idx" ON "incidents" USING btree ("ward_id");--> statement-breakpoint
CREATE INDEX "incidents_point_gix" ON "incidents" USING gist ("point");--> statement-breakpoint
CREATE INDEX "reviews_incident_id_idx" ON "reviews" USING btree ("incident_id");