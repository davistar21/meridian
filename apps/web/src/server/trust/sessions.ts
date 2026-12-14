import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  b64urlEncode,
  type EnrolmentRequestView,
  type EnrolmentSessionDetail,
  type EnrolmentSessionSummary,
} from "@meridian/core";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { enrolmentCodes, enrolmentRequests, enrolmentSessions, wards } from "../db/schema";
import { ApiError, conflict, notFound } from "../http/errors";
import {
  createEnrolmentCode,
  getOrCreateIssuerKey,
  listCustodianKeys,
  registerObserver,
  type EscrowInput,
} from "./service";

/**
 * Group enrolment sessions (ADR-004). The officer's screen shows a code that
 * changes every minute; a phone that scans it gets a 15-minute join pass,
 * seals its own identity, and waits in a queue the officer approves by match
 * number. Nothing here stores or sees a name.
 */

export const CODE_STEP_MS = 60_000;
export const JOIN_PASS_MS = 15 * 60_000;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const STATUSES_USING_CAP = ["pending", "approved", "delivered"] as const;

// ---------------------------------------------------------------------------
// Codes, passes and tokens
// ---------------------------------------------------------------------------

const hmac = (secret: string, message: string) =>
  createHmac("sha256", Buffer.from(secret, "base64url")).update(message).digest();

/** Six Crockford characters (30 bits) for one minute of one session, shown as XXX-XXX. */
export function sessionCode(secret: string, step: number): string {
  const mac = hmac(secret, `code:${step}`);
  let bits = mac.readUInt32BE(0) >>> 2; // 30 bits
  let out = "";
  for (let i = 0; i < 6; i++) {
    out = CROCKFORD[bits & 31] + out;
    bits >>>= 5;
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

const stepAt = (now: number) => Math.floor(now / CODE_STEP_MS);
const normalise = (code: string) =>
  code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");

/** This minute's code or the last one, so a scan just as it changes still works. */
export function codeMatches(secret: string, code: string, now: number): boolean {
  const given = Buffer.from(normalise(code));
  return [stepAt(now), stepAt(now) - 1].some((step) => {
    const want = Buffer.from(normalise(sessionCode(secret, step)));
    return want.length === given.length && timingSafeEqual(want, given);
  });
}

/** `${sessionId}.${expiresAtMs}.${mac}`: nothing stored, checked against the session secret. */
export function makeJoinPass(sessionId: string, secret: string, now: number): string {
  const exp = now + JOIN_PASS_MS;
  return `${sessionId}.${exp}.${hmac(secret, `join:${sessionId}:${exp}`).toString("base64url")}`;
}

function readJoinPass(pass: string): { sessionId: string; exp: number; mac: string } | null {
  const [sessionId, exp, mac] = pass.split(".");
  if (!sessionId || !exp || !mac || !/^\d+$/.test(exp)) return null;
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) return null;
  return { sessionId, exp: Number(exp), mac };
}

function joinPassValid(pass: { sessionId: string; exp: number; mac: string }, secret: string) {
  const want = hmac(secret, `join:${pass.sessionId}:${pass.exp}`);
  const given = Buffer.from(pass.mac, "base64url");
  return want.length === given.length && timingSafeEqual(want, given);
}

const hashToken = (token: string) =>
  createHmac("sha256", "enrolment-request").update(token).digest("hex");

function newHandle(): string {
  return Array.from(randomBytes(8), (b) => CROCKFORD[b & 31]).join("");
}

// ---------------------------------------------------------------------------
// Throttling wrong codes, per session (never per IP: ADR-004)
// ---------------------------------------------------------------------------

const WRONG_CODE_LIMIT = 30;
const wrongCodes = new Map<string, { count: number; resetAt: number }>();

function throttled(handle: string, now: number): boolean {
  const bucket = wrongCodes.get(handle);
  return Boolean(bucket && bucket.resetAt > now && bucket.count >= WRONG_CODE_LIMIT);
}

function recordWrongCode(handle: string, now: number) {
  const bucket = wrongCodes.get(handle);
  if (!bucket || bucket.resetAt <= now) wrongCodes.set(handle, { count: 1, resetAt: now + 60_000 });
  else bucket.count += 1;
}

// ---------------------------------------------------------------------------
// Officer side
// ---------------------------------------------------------------------------

type SessionRow = typeof enrolmentSessions.$inferSelect;

const isOpen = (s: SessionRow, now: number) =>
  !s.closedAt && s.opensAt.getTime() <= now && now < s.closesAt.getTime();

export async function createSession(
  db: Db,
  input: { wardId: string; electionDate: string; cap: number; minutes: number },
  userId: string,
  now = Date.now(),
): Promise<EnrolmentSessionSummary> {
  const [ward] = await db.select({ id: wards.id }).from(wards).where(eq(wards.id, input.wardId));
  if (!ward) throw notFound("Ward");
  // Made now, so the first phone doesn't wait for a 2048-bit key.
  await getOrCreateIssuerKey(db, input.wardId, input.electionDate);

  const [row] = await db
    .insert(enrolmentSessions)
    .values({
      handle: newHandle(),
      secret: b64urlEncode(randomBytes(32)),
      wardId: input.wardId,
      electionDate: input.electionDate,
      cap: input.cap,
      opensAt: new Date(now),
      closesAt: new Date(now + input.minutes * 60_000),
      createdBy: userId,
    })
    .returning({ id: enrolmentSessions.id });
  if (!row) throw new Error("session insert failed");
  const [summary] = await summaries(db, [row.id]);
  if (!summary) throw new Error("session summary missing");
  return summary;
}

async function summaries(db: Db, ids?: string[]): Promise<EnrolmentSessionSummary[]> {
  const counts = db
    .select({
      sessionId: enrolmentRequests.sessionId,
      pending: sql<number>`count(*) filter (where ${enrolmentRequests.status} = 'pending')`.as(
        "pending",
      ),
      enrolled:
        sql<number>`count(*) filter (where ${enrolmentRequests.status} in ('approved', 'delivered'))`.as(
          "enrolled",
        ),
    })
    .from(enrolmentRequests)
    .groupBy(enrolmentRequests.sessionId)
    .as("counts");

  const rows = await db
    .select({
      session: enrolmentSessions,
      wardName: wards.name,
      pending: counts.pending,
      enrolled: counts.enrolled,
    })
    .from(enrolmentSessions)
    .innerJoin(wards, eq(wards.id, enrolmentSessions.wardId))
    .leftJoin(counts, eq(counts.sessionId, enrolmentSessions.id))
    .where(ids ? inArray(enrolmentSessions.id, ids) : undefined)
    .orderBy(desc(enrolmentSessions.createdAt))
    .limit(ids ? ids.length : 20);

  return rows.map(({ session: s, wardName, pending, enrolled }) => {
    const p = Number(pending ?? 0);
    const e = Number(enrolled ?? 0);
    return {
      id: s.id,
      handle: s.handle,
      wardId: s.wardId,
      wardName,
      electionDate: s.electionDate,
      cap: s.cap,
      opensAt: s.opensAt.toISOString(),
      closesAt: s.closesAt.toISOString(),
      closedAt: s.closedAt?.toISOString() ?? null,
      used: p + e,
      pending: p,
      enrolled: e,
    };
  });
}

/** The 20 most recent sessions, newest first. */
export function listSessions(db: Db): Promise<EnrolmentSessionSummary[]> {
  return summaries(db);
}

export async function getSession(
  db: Db,
  id: string,
  now = Date.now(),
): Promise<EnrolmentSessionDetail> {
  const [row] = await db.select().from(enrolmentSessions).where(eq(enrolmentSessions.id, id));
  if (!row) throw notFound("Session");
  const [summary] = await summaries(db, [id]);
  if (!summary) throw notFound("Session");
  const requests = await db
    .select({
      id: enrolmentRequests.id,
      matchCode: enrolmentRequests.matchCode,
      status: enrolmentRequests.status,
      createdAt: enrolmentRequests.createdAt,
      decidedAt: enrolmentRequests.decidedAt,
    })
    .from(enrolmentRequests)
    .where(eq(enrolmentRequests.sessionId, id))
    .orderBy(desc(enrolmentRequests.createdAt));

  const open = isOpen(row, now);
  return {
    ...summary,
    code: open ? sessionCode(row.secret, stepAt(now)) : null,
    secondsLeft: Math.ceil((CODE_STEP_MS - (now % CODE_STEP_MS)) / 1000),
    requests: requests.map((r): EnrolmentRequestView => ({
      id: r.id,
      matchCode: r.matchCode,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      decidedAt: r.decidedAt?.toISOString() ?? null,
    })),
  };
}

export async function closeSession(db: Db, id: string, now = Date.now()): Promise<void> {
  const closed = await db
    .update(enrolmentSessions)
    .set({ closedAt: new Date(now) })
    .where(and(eq(enrolmentSessions.id, id), isNull(enrolmentSessions.closedAt)))
    .returning({ id: enrolmentSessions.id });
  if (closed.length === 0) {
    const [exists] = await db
      .select({ id: enrolmentSessions.id })
      .from(enrolmentSessions)
      .where(eq(enrolmentSessions.id, id));
    if (!exists) throw notFound("Session");
  }
}

/** Approve or reject a pending request. Approving never goes over the cap. */
export async function decideRequest(
  db: Db,
  requestId: string,
  approve: boolean,
  userId: string,
  now = Date.now(),
): Promise<EnrolmentRequestView> {
  const [row] = await db
    .update(enrolmentRequests)
    .set({ status: approve ? "approved" : "rejected", decidedBy: userId, decidedAt: new Date(now) })
    .where(and(eq(enrolmentRequests.id, requestId), eq(enrolmentRequests.status, "pending")))
    .returning();
  if (!row) {
    const [exists] = await db
      .select({ id: enrolmentRequests.id })
      .from(enrolmentRequests)
      .where(eq(enrolmentRequests.id, requestId));
    if (!exists) throw notFound("Request");
    throw conflict("This request was already decided");
  }
  return {
    id: row.id,
    matchCode: row.matchCode,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Phone side (no session)
// ---------------------------------------------------------------------------

const WRONG_CODE = "That code isn't valid. Scan the officer's screen again.";

export async function joinSession(
  db: Db,
  input: { handle: string; code: string },
  now = Date.now(),
) {
  const handle = normalise(input.handle);
  if (throttled(handle, now)) {
    throw new ApiError("rate_limited", "Too many wrong codes for this session. Wait a minute.");
  }
  const [row] = await db
    .select({ session: enrolmentSessions, wardName: wards.name })
    .from(enrolmentSessions)
    .innerJoin(wards, eq(wards.id, enrolmentSessions.wardId))
    .where(eq(enrolmentSessions.handle, handle));
  if (!row || !codeMatches(row.session.secret, input.code, now)) {
    recordWrongCode(handle, now);
    throw new ApiError("bad_request", WRONG_CODE);
  }
  if (!isOpen(row.session, now)) throw conflict("This enrolment session has closed.");

  const custodianKeys = await listCustodianKeys(db);
  if (custodianKeys.length !== 3) {
    throw new ApiError("unavailable", "Enrolment isn't set up yet. Tell the officer.");
  }
  return {
    joinPass: makeJoinPass(row.session.id, row.session.secret, now),
    wardName: row.wardName,
    electionDate: row.session.electionDate,
    custodianKeys,
  };
}

export async function createRequest(
  db: Db,
  input: { joinPass: string; escrow: EscrowInput },
  now = Date.now(),
): Promise<{ requestId: string; matchCode: string; token: string }> {
  const pass = readJoinPass(input.joinPass);
  const expired = () => new ApiError("bad_request", "This join has expired. Scan the code again.");
  if (!pass) throw expired();
  const [session] = await db
    .select()
    .from(enrolmentSessions)
    .where(eq(enrolmentSessions.id, pass.sessionId));
  if (!session || !joinPassValid(pass, session.secret) || pass.exp <= now) throw expired();
  if (!isOpen(session, now)) throw conflict("This enrolment session has closed.");

  return db.transaction(async (tx) => {
    // Lock the session row so two phones can't both take the last place.
    await tx
      .select({ id: enrolmentSessions.id })
      .from(enrolmentSessions)
      .where(eq(enrolmentSessions.id, session.id))
      .for("update");
    const [{ used } = { used: 0 }] = await tx
      .select({ used: sql<number>`count(*)` })
      .from(enrolmentRequests)
      .where(
        and(
          eq(enrolmentRequests.sessionId, session.id),
          inArray(enrolmentRequests.status, [...STATUSES_USING_CAP]),
        ),
      );
    if (Number(used) >= session.cap) throw conflict("This session is full. Ask the officer.");

    const { escrowId } = await registerObserver(tx as unknown as Db, input.escrow);
    const token = randomBytes(32).toString("base64url");
    const taken = new Set(
      (
        await tx
          .select({ m: enrolmentRequests.matchCode })
          .from(enrolmentRequests)
          .where(eq(enrolmentRequests.sessionId, session.id))
      ).map((r) => r.m),
    );
    const newMatchCode = () => String(randomInt(0, 10_000)).padStart(4, "0");
    let matchCode = newMatchCode();
    while (taken.has(matchCode)) matchCode = newMatchCode();

    const [row] = await tx
      .insert(enrolmentRequests)
      .values({
        sessionId: session.id,
        escrowId,
        matchCode,
        tokenHash: hashToken(token),
        status: "pending",
        createdAt: new Date(now),
      })
      .returning({ id: enrolmentRequests.id });
    if (!row) throw new Error("request insert failed");
    return { requestId: row.id, matchCode, token };
  });
}

/**
 * The phone polls this. Once approved it gets a single-use code for its
 * escrow, ward and day; if that answer was lost, asking again replaces the
 * code until it is redeemed.
 */
export async function requestStatus(db: Db, requestId: string, token: string) {
  const [row] = await db
    .select({ request: enrolmentRequests, session: enrolmentSessions })
    .from(enrolmentRequests)
    .innerJoin(enrolmentSessions, eq(enrolmentSessions.id, enrolmentRequests.sessionId))
    .where(eq(enrolmentRequests.id, requestId));
  // Both sides are 64 hex characters, so the comparison is constant-time.
  if (!row || !timingSafeEqual(Buffer.from(row.request.tokenHash), Buffer.from(hashToken(token)))) {
    throw notFound("Request");
  }
  const { request, session } = row;
  if (request.status === "pending" || request.status === "rejected") {
    return { status: request.status, ticket: null };
  }

  const [existing] = await db
    .select({ redeemedAt: enrolmentCodes.redeemedAt })
    .from(enrolmentCodes)
    .where(
      and(
        eq(enrolmentCodes.escrowId, request.escrowId),
        eq(enrolmentCodes.wardId, session.wardId),
        eq(enrolmentCodes.electionDate, session.electionDate),
      ),
    );
  if (existing?.redeemedAt) return { status: "delivered" as const, ticket: null };

  const ticket = await createEnrolmentCode(db, {
    escrowId: request.escrowId,
    wardId: session.wardId,
    electionDate: session.electionDate,
  });
  await db
    .update(enrolmentRequests)
    .set({ status: "delivered" })
    .where(eq(enrolmentRequests.id, request.id));
  return {
    status: "delivered" as const,
    ticket: { code: ticket.code, issuerKeyId: ticket.issuerKeyId },
  };
}

/** Roster import: register up to 200 sealed identities in one transaction, in order. */
export async function registerObserversBatch(db: Db, escrows: EscrowInput[]) {
  return db.transaction(async (tx) => {
    const escrowIds: string[] = [];
    for (const escrow of escrows) {
      escrowIds.push((await registerObserver(tx as unknown as Db, escrow)).escrowId);
    }
    return { escrowIds };
  });
}
