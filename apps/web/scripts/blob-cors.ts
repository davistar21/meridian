/**
 * Let browsers talk to blob storage: phones PUT evidence with signed URLs,
 * and staff GET media and packs. Without CORS the browser blocks both.
 *
 *   pnpm blob:cors                      # localhost :3000 (dev), :3100 (demo build), :3200 (e2e)
 *   APP_ORIGINS=https://meridian.example pnpm blob:cors
 *
 * Safe to run again; it replaces the CORS rules.
 */
import { BlobServiceClient } from "@azure/storage-blob";

const connection = process.env.BLOB_CONNECTION_STRING;
if (!connection) throw new Error("BLOB_CONNECTION_STRING is not set");

const origins = (
  process.env.APP_ORIGINS ?? "http://localhost:3000,http://localhost:3100,http://localhost:3200"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const service = BlobServiceClient.fromConnectionString(connection);
await service.setProperties({
  cors: [
    {
      allowedOrigins: origins.join(","),
      allowedMethods: "GET,HEAD,PUT,OPTIONS",
      // Origins are the real gate; the signed URL decides what can be written.
      allowedHeaders: "*",
      exposedHeaders: "etag,x-ms-request-id",
      maxAgeInSeconds: 3600,
    },
  ],
});
console.log(`blob CORS set for ${origins.join(", ")}`);
