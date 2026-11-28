import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "../src/server/db/connect";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const { db, sql } = createDb(url, { max: 1 });
await migrate(db, {
  migrationsFolder: new URL("../drizzle", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"),
});
await sql.end();
process.stdout.write("migrations applied\n");
