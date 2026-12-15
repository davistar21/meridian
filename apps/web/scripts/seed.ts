import { createDb } from "../src/server/db/connect";
import { seedSynthetic } from "../src/server/db/seed/synthetic";
import { uploadDemoMedia } from "./demo-media";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed production");

const { db, sql } = createDb(url, { max: 1 });
await seedSynthetic(db);
await sql.end();
process.stdout.write("synthetic data seeded\n");

const blobs = process.env.BLOB_CONNECTION_STRING;
if (!blobs) {
  process.stdout.write("BLOB_CONNECTION_STRING not set: skipped sample media\n");
} else {
  process.stdout.write(`sample media: ${await uploadDemoMedia(blobs)} uploaded\n`);
}
