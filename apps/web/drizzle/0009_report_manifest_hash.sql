ALTER TABLE "reports" ADD COLUMN "manifest_hash" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_manifest_hash_unique" ON "reports" USING btree ("manifest_hash");