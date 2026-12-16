CREATE TABLE "voter_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text" text NOT NULL,
	"key" text NOT NULL,
	"times_seen" integer DEFAULT 1 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"suggestion" jsonb,
	"verdict" text,
	"explanation" text,
	"clauses" integer[],
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "voter_claims_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "voter_claims" ADD CONSTRAINT "voter_claims_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voter_claims_first_seen_idx" ON "voter_claims" USING btree ("first_seen_at");