import { eq, inArray } from "drizzle-orm";
import { recordAccess } from "../src/server/custody/service";
import { incidentReports, incidents, reports, reviews } from "../src/server/db/schema";
import { DEMO_USERS } from "../src/server/db/seed/synthetic";
import { requestPack } from "../src/server/evidence/service";
import { getBlobStore } from "../src/server/storage/blob";
import { testDb } from "./helpers";
import { prepareReport, sendReport, twoPlaces } from "./ingest";

export const legalId = DEMO_USERS.find((u) => u.role === "legal")!.id;
const analystId = DEMO_USERS.find((u) => u.role === "vetted_analyst")!.id;

/** Read a stored blob back into one buffer. */
export async function readBlob(key: string): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  for await (const part of (await getBlobStore().read(key))!) parts.push(part);
  return Buffer.concat(parts);
}

/** Two accepted reports at one place; the second is then rejected by the media check. */
export async function incidentWithReports() {
  const [place] = await twoPlaces();
  const good = await prepareReport({ placeId: place.id });
  const bad = await prepareReport({ placeId: place.id });
  const goodId = (await sendReport(good.body)).json.reportId as string;
  const badId = (await sendReport(bad.body)).json.reportId as string;
  await testDb()
    .update(reports)
    .set({ status: "rejected", rejectionReason: "media_check_failed: chunk 3 hash mismatch" })
    .where(eq(reports.id, badId));
  await testDb()
    .update(incidentReports)
    .set({ status: "rejected" })
    .where(eq(incidentReports.reportId, badId));
  // Same place and time means earlier tests' reports share the incident; give these two their own.
  const [membership] = await testDb()
    .select({ incidentId: incidentReports.incidentId })
    .from(incidentReports)
    .where(eq(incidentReports.reportId, goodId));
  const [original] = await testDb()
    .select()
    .from(incidents)
    .where(eq(incidents.id, membership!.incidentId));
  const [own] = await testDb()
    .insert(incidents)
    .values({ ...original!, id: crypto.randomUUID() })
    .returning({ id: incidents.id });
  await testDb()
    .update(incidentReports)
    .set({ incidentId: own!.id })
    .where(inArray(incidentReports.reportId, [goodId, badId]));
  // An analyst sends it to legal; legal officers can't open anything else.
  await testDb().insert(reviews).values({
    incidentId: own!.id,
    byUserId: analystId,
    action: "confirm",
    type: original!.type,
    outcome: "legal",
    credible: true,
    comment: "For legal.",
  });
  return { incidentId: own!.id, goodId, badId, good };
}

/** Build a real pack for a fresh incident and return the zip bytes. */
export async function builtPack() {
  const made = await incidentWithReports();
  // A staff member looks at the incident first, so the pack has custody log entries.
  await recordAccess(testDb(), {
    actorUserId: legalId,
    action: "view_incident_location",
    subject: { incidentId: made.incidentId },
  });
  const { packId, built } = await requestPack(testDb(), getBlobStore(), made.incidentId, legalId);
  await built;
  return { ...made, packId, zip: await readBlob(`evidence-packs/${packId}.zip`) };
}
