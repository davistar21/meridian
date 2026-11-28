import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "../src/server/db/connect";
import { seedSynthetic } from "../src/server/db/seed/synthetic";
import { TEST_DATABASE_URL } from "./env";

/** Runs once before all integration tests: empty, migrate and seed the test database. */
export default async function setup() {
  const { db, sql } = createDb(TEST_DATABASE_URL, { max: 1 });
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA public CASCADE`;
  await sql`CREATE SCHEMA public`;
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  await seedSynthetic(db);
  await sql.end();
}
