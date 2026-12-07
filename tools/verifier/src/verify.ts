/**
 * Offline checks for a Meridian evidence pack. No network, no Meridian server.
 * Uses only WebCrypto and plain JavaScript, so the same code can run in a
 * browser page later (TO-DO) as well as on the command line.
 */
import {
  b64urlDecode,
  canonicalJson,
  SignedManifest,
  sha256Hex,
  utf8,
  verifyChain,
  verifyManifest,
  verifyPseudonym,
} from "@meridian/core";
import { unzipSync } from "fflate";

export interface Check {
  /** What was checked, e.g. "pack.json" or "report 1a2b…". */
  subject: string;
  ok: boolean;
  /** Plain-language result. On failure, says exactly what doesn't match. */
  detail: string;
}

export interface IssuerKeyReport {
  id: string;
  wardId: string;
  electionDate: string;
  /** Short serial code of the stamp, for comparing with the CSO's official list. */
  serial: string;
  /** true/false when an official list was given; null when it wasn't. */
  onOfficialList: boolean | null;
}

export interface PackReport {
  ok: boolean;
  /** SHA-256 of the whole zip: compare with the pack_built / pack_certified log entries. */
  zipSha256: string;
  packId: string | null;
  incidentId: string | null;
  checks: Check[];
  issuerKeys: IssuerKeyReport[];
  /** Things the reader should know that are not pass/fail. */
  notes: string[];
}

export interface OfficialKey {
  publicKeySpki: string;
}

export interface VerifyOptions {
  /** The CSO's official issuer keys. When given, any stamp not on it fails. */
  officialKeys?: readonly OfficialKey[];
}

interface PackListing {
  packId: string;
  incidentId: string;
  files: { path: string; sha256: string; byteLength: number }[];
}

interface CredentialFile {
  pseudonym: string;
  signature: string;
  issuerKeyId: string;
  wardId: string;
  electionDate: string;
}

interface IssuerKeyFile {
  id: string;
  wardId: string;
  electionDate: string;
  publicKeySpki: string;
}

interface CustodyEntry {
  seq: number;
  at: string;
  actorUserId: string | null;
  action: string;
  subject: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

const decoder = new TextDecoder();
const parseJson = <T>(bytes: Uint8Array): T => JSON.parse(decoder.decode(bytes)) as T;
const short = (id: string) => id.slice(0, 8);

/** First 16 hex characters of the key's SHA-256, grouped in fours: ABCD-EF01-2345-6789. */
export async function keySerial(publicKeySpki: string): Promise<string> {
  const hex = (await sha256Hex(b64urlDecode(publicKeySpki))).slice(0, 16).toUpperCase();
  return hex.match(/.{4}/g)?.join("-") ?? hex;
}

export async function verifyPack(
  zip: Uint8Array,
  options: VerifyOptions = {},
): Promise<PackReport> {
  const checks: Check[] = [];
  const notes: string[] = [];
  const pass = (subject: string, detail: string) => checks.push({ subject, ok: true, detail });
  const fail = (subject: string, detail: string) => checks.push({ subject, ok: false, detail });
  const zipSha256 = await sha256Hex(zip);
  const report = (
    packId: string | null,
    incidentId: string | null,
    issuerKeys: IssuerKeyReport[],
  ) => ({
    ok: checks.length > 0 && checks.every((c) => c.ok),
    zipSha256,
    packId,
    incidentId,
    checks,
    issuerKeys,
    notes,
  });

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    fail("zip", "The file is not a readable zip.");
    return report(null, null, []);
  }

  // 1. Every file matches the fingerprint listed in pack.json, and nothing extra or missing.
  const listingBytes = files["pack.json"];
  if (!listingBytes) {
    fail("pack.json", "The pack has no pack.json file list.");
    return report(null, null, []);
  }
  let listing: PackListing;
  try {
    listing = parseJson<PackListing>(listingBytes);
  } catch {
    fail("pack.json", "pack.json is not valid JSON.");
    return report(null, null, []);
  }

  let filesOk = true;
  for (const entry of listing.files) {
    const bytes = files[entry.path];
    if (!bytes) {
      fail(entry.path, "Listed in pack.json but missing from the zip.");
      filesOk = false;
    } else if (bytes.length !== entry.byteLength || (await sha256Hex(bytes)) !== entry.sha256) {
      fail(entry.path, "Changed: its fingerprint no longer matches pack.json.");
      filesOk = false;
    }
  }
  const listed = new Set(listing.files.map((f) => f.path));
  for (const path of Object.keys(files)) {
    if (path !== "pack.json" && !path.endsWith("/") && !listed.has(path)) {
      fail(path, "In the zip but not listed in pack.json (added after packing).");
      filesOk = false;
    }
  }
  if (filesOk)
    pass("files", `All ${listing.files.length} files match their fingerprints in pack.json.`);

  // 2. Issuer keys ("stamps"): serial codes, and the official list if given.
  const official = options.officialKeys
    ? new Set(options.officialKeys.map((k) => k.publicKeySpki))
    : null;
  const keyFiles = new Map<string, IssuerKeyFile>();
  const issuerKeys: IssuerKeyReport[] = [];
  for (const path of Object.keys(files).filter((p) => /^issuer-keys\/[^/]+\.json$/.test(p))) {
    const key = parseJson<IssuerKeyFile>(files[path] ?? new Uint8Array());
    keyFiles.set(key.id, key);
    const onOfficialList = official ? official.has(key.publicKeySpki) : null;
    const serial = await keySerial(key.publicKeySpki);
    issuerKeys.push({
      id: key.id,
      wardId: key.wardId,
      electionDate: key.electionDate,
      serial,
      onOfficialList,
    });
    if (onOfficialList === false) {
      fail(
        `stamp ${serial}`,
        `The stamp for ward ${key.wardId} on ${key.electionDate} is NOT on the official list.`,
      );
    }
  }
  if (official && issuerKeys.every((k) => k.onOfficialList)) {
    pass("stamps", `All ${issuerKeys.length} stamps are on the official list.`);
  }
  if (!official) {
    notes.push(
      "Code names were checked against the stamps inside this pack. Compare each stamp's serial code with the CSO's official list, or run again with the official list, to rule out a swapped stamp.",
    );
  }

  // 3. Each report: phone signature, video chain, every video piece, sensor log, code name.
  const reportIds = [
    ...new Set(
      Object.keys(files)
        .map((p) => /^reports\/([^/]+)\//.exec(p)?.[1])
        .filter((id): id is string => id !== undefined),
    ),
  ];
  for (const id of reportIds) {
    await checkReport(id, files, keyFiles, pass, fail);
  }
  if (reportIds.length === 0) notes.push("This pack contains no accepted reports.");

  // 4. Custody log entries: each entry's own fingerprint, and links where entries are consecutive.
  const custodyBytes = files["custody-log.json"];
  if (custodyBytes) {
    const entries = parseJson<CustodyEntry[]>(custodyBytes);
    let custodyOk = true;
    for (const [i, e] of entries.entries()) {
      const expected = await sha256Hex(
        utf8(
          e.prevHash +
            canonicalJson({
              at: e.at,
              actorUserId: e.actorUserId,
              action: e.action,
              subject: e.subject,
            }),
        ),
      );
      if (expected !== e.hash) {
        fail(`custody log entry #${e.seq}`, "Edited: its fingerprint doesn't match its contents.");
        custodyOk = false;
      }
      const prev = entries[i - 1];
      if (prev && prev.seq === e.seq - 1 && e.prevHash !== prev.hash) {
        fail(`custody log entry #${e.seq}`, "Broken link to the entry before it.");
        custodyOk = false;
      }
    }
    if (custodyOk) pass("custody log", `All ${entries.length} log entries are unaltered.`);
    notes.push(
      "The custody log here holds only this incident's entries, not the whole log, so the check proves each entry is unaltered but cannot prove none were left out.",
    );
  }

  const verification = files["verification-report.json"];
  if (verification) {
    const rejected = parseJson<{ rejected?: { reportId: string; reason: string | null }[] }>(
      verification,
    ).rejected;
    for (const r of rejected ?? []) {
      notes.push(
        `Report ${short(r.reportId)} was rejected (${r.reason ?? "no reason given"}); its files are not in the pack.`,
      );
    }
  }
  notes.push(
    "analysis.json files are decision support only, not evidence; they are not checked here.",
  );

  return report(listing.packId, listing.incidentId, issuerKeys);
}

async function checkReport(
  id: string,
  files: Record<string, Uint8Array>,
  keys: ReadonlyMap<string, IssuerKeyFile>,
  pass: (subject: string, detail: string) => void,
  fail: (subject: string, detail: string) => void,
): Promise<void> {
  const dir = `reports/${id}`;
  const subject = `report ${short(id)}`;
  const find = (prefix: string) => Object.keys(files).find((p) => p.startsWith(`${dir}/${prefix}`));

  const manifestBytes = files[`${dir}/manifest.json`];
  const parsed = manifestBytes ? SignedManifest.safeParse(parseJson(manifestBytes)) : null;
  if (!parsed?.success) return fail(subject, "manifest.json is missing or malformed.");
  const signed = parsed.data;
  const { manifest } = signed;
  let ok = true;

  if (!(await verifyManifest(signed))) {
    fail(
      subject,
      "The phone's signature over the manifest does not match (manifest changed after capture).",
    );
    ok = false;
  }

  const chain = await verifyChain(manifest.chunks);
  if (!chain.ok) {
    fail(subject, `The chain of fingerprints breaks at video piece ${chain.failedIndex}.`);
    ok = false;
  }

  const mediaPath = find("media.");
  const media = mediaPath ? files[mediaPath] : undefined;
  if (!media) {
    fail(subject, "The original video/photo file is missing.");
    ok = false;
  } else {
    const total = manifest.chunks.reduce((sum, c) => sum + c.byteLength, 0);
    if (media.length !== manifest.media.byteLength || total !== media.length) {
      fail(
        subject,
        `The video is ${media.length} bytes but the phone recorded ${manifest.media.byteLength}.`,
      );
      ok = false;
    } else {
      let offset = 0;
      for (const chunk of manifest.chunks) {
        const piece = media.subarray(offset, offset + chunk.byteLength);
        offset += chunk.byteLength;
        if ((await sha256Hex(piece)) !== chunk.mediaSha256) {
          fail(
            subject,
            `Video piece ${chunk.index} was altered (seconds ${chunk.index * 2}-${chunk.index * 2 + 2}).`,
          );
          ok = false;
        }
      }
      if (ok && (await sha256Hex(media)) !== manifest.media.sha256) {
        fail(subject, "The video's overall fingerprint does not match what the phone signed.");
        ok = false;
      }
    }
  }

  const sensorPath = find("sensor-log.");
  const sensor = sensorPath ? files[sensorPath] : undefined;
  if (!sensor || (await sha256Hex(sensor)) !== manifest.sensorLog.sha256) {
    fail(subject, "The sensor log is missing or altered.");
    ok = false;
  }

  const credentialBytes = files[`${dir}/credential.json`];
  if (!credentialBytes) {
    fail(subject, "The code name (credential.json) is missing.");
    ok = false;
  } else {
    const credential = parseJson<CredentialFile>(credentialBytes);
    const key = keys.get(credential.issuerKeyId);
    if (!key) {
      fail(subject, "The stamp this code name was issued under is not in the pack.");
      ok = false;
    } else if (key.wardId !== credential.wardId || key.electionDate !== credential.electionDate) {
      fail(subject, "The code name claims a different ward or day than its stamp.");
      ok = false;
    } else if (
      !(await verifyPseudonym(
        b64urlDecode(key.publicKeySpki),
        b64urlDecode(credential.pseudonym),
        b64urlDecode(credential.signature),
      ))
    ) {
      fail(subject, "The code name was not genuinely issued under its stamp.");
      ok = false;
    }
  }

  if (ok) {
    pass(
      subject,
      `Phone signature, ${manifest.chunks.length} video pieces, sensor log and code name all check out.`,
    );
  }
}
