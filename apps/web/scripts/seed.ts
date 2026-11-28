import { createDb } from "../src/server/db/connect";
import { seedSynthetic } from "../src/server/db/seed/synthetic";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed production");

const { db, sql } = createDb(url, { max: 1 });
await seedSynthetic(db);
await sql.end();
process.stdout.write("synthetic data seeded\n");
