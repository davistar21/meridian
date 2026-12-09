CREATE TYPE "public"."review_outcome" AS ENUM('escalate', 'publish', 'legal', 'record', 'dismiss');--> statement-breakpoint
ALTER TABLE "incident_reports" ADD COLUMN "place_id" uuid;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "place_id" uuid;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "day" date;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "credible" boolean;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "corrected_type" "incident_type";--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "outcome" "review_outcome";--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "escalated_to" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_place_id_polling_units_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."polling_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incidents_place_type_day_idx" ON "incidents" USING btree ("place_id","type","day");