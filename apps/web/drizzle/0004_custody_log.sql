CREATE TABLE "custody_log" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"subject" jsonb NOT NULL,
	"prev_hash" text NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "custody_log_hash_unique" ON "custody_log" USING btree ("hash");--> statement-breakpoint
-- Hand-written: the custody log is append-only. Rows can be inserted, never changed or removed.
CREATE FUNCTION "custody_log_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'custody_log is append-only (% refused)', TG_OP;
END
$$;
--> statement-breakpoint
CREATE TRIGGER "custody_log_no_update_delete" BEFORE UPDATE OR DELETE ON "custody_log"
	FOR EACH ROW EXECUTE FUNCTION "custody_log_append_only"();
--> statement-breakpoint
CREATE TRIGGER "custody_log_no_truncate" BEFORE TRUNCATE ON "custody_log"
	FOR EACH STATEMENT EXECUTE FUNCTION "custody_log_append_only"();
