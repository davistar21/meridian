import { readFile } from "node:fs/promises";
import { BlobServiceClient } from "@azure/storage-blob";
import { createDb } from "../src/server/db/connect";
import { demoMediaFiles } from "../src/server/db/seed/incidents";
import { seedSynthetic } from "../src/server/db/seed/synthetic";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed production");

const { db, sql } = createDb(url, { max: 1 });
await seedSynthetic(db);
await sql.end();
process.stdout.write("synthetic data seeded\n");

// Sample media for the seeded reports: synthetic pictures and clips, each
// labelled as such, so the incident page has something to show.
const blobs = process.env.BLOB_CONNECTION_STRING;
if (!blobs) {
  process.stdout.write("BLOB_CONNECTION_STRING not set: skipped sample media\n");
} else {
  const container = BlobServiceClient.fromConnectionString(blobs).getContainerClient(
    process.env.BLOB_CONTAINER ?? "evidence",
  );
  await container.createIfNotExists();
  let uploaded = 0;
  for (const media of demoMediaFiles()) {
    const blob = container.getBlockBlobClient(media.key);
    if (await blob.exists()) continue;
    const body = await readFile(new URL(`./demo-media/${media.file}`, import.meta.url));
    await blob.uploadData(body, { blobHTTPHeaders: { blobContentType: media.contentType } });
    uploaded += 1;
  }
  process.stdout.write(`sample media: ${uploaded} uploaded\n`);
}
