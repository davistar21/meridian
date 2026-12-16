import { readFile } from "node:fs/promises";
import { BlobServiceClient } from "@azure/storage-blob";
import { demoMediaFiles } from "../src/server/db/seed/incidents";

/**
 * Sample media for the seeded reports: synthetic pictures and clips, each
 * labelled as such, so the incident page has something to show. Files already
 * there are left alone. Returns how many were uploaded.
 */
export async function uploadDemoMedia(connectionString: string): Promise<number> {
  const container = BlobServiceClient.fromConnectionString(connectionString).getContainerClient(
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
  return uploaded;
}
