import { createDb } from "../src/server/db/connect";
import { seedDemoData } from "../src/server/db/seed/demo";
import { uploadDemoMedia } from "./demo-media";

/**
 * Load the made-up incidents on a deployed site for a demo. Unlike db:seed it
 * creates no account anyone can sign in to, so it may run in production.
 */
const url = process.env.DATABASE_URL;
const blobs = process.env.BLOB_CONNECTION_STRING;
if (!url) throw new Error("DATABASE_URL is required");
if (!blobs) throw new Error("BLOB_CONNECTION_STRING is required");

const { db, sql } = createDb(url, { max: 1 });
try {
  await seedDemoData(db);
} finally {
  await sql.end();
}
const uploaded = await uploadDemoMedia(blobs);
process.stdout.write(`demo data loaded, sample media: ${uploaded} uploaded\n`);
