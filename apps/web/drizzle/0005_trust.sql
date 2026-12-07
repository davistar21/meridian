CREATE TYPE "public"."custodian" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TABLE "custodian_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"custodian" "custodian" NOT NULL,
	"public_key_spki" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "enrolment_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"escrow_id" uuid NOT NULL,
	"ward_id" uuid NOT NULL,
	"election_date" date NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escrow_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scheme_version" integer NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"shares" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issuer_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"ward_id" uuid NOT NULL,
	"election_date" date NOT NULL,
	"public_key_spki" text NOT NULL,
	"private_key_ciphertext" text NOT NULL,
	"private_key_iv" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "enrolment_codes" ADD CONSTRAINT "enrolment_codes_escrow_id_escrow_records_id_fk" FOREIGN KEY ("escrow_id") REFERENCES "public"."escrow_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment_codes" ADD CONSTRAINT "enrolment_codes_ward_id_wards_id_fk" FOREIGN KEY ("ward_id") REFERENCES "public"."wards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer_keys" ADD CONSTRAINT "issuer_keys_ward_id_wards_id_fk" FOREIGN KEY ("ward_id") REFERENCES "public"."wards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custodian_keys_current_unique" ON "custodian_keys" USING btree ("custodian") WHERE "custodian_keys"."retired_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "enrolment_codes_code_hash_unique" ON "enrolment_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "enrolment_codes_escrow_ward_date_unique" ON "enrolment_codes" USING btree ("escrow_id","ward_id","election_date");--> statement-breakpoint
CREATE UNIQUE INDEX "issuer_keys_ward_date_unique" ON "issuer_keys" USING btree ("ward_id","election_date");