import { hash, verify } from "@node-rs/argon2";

type HashOptions = NonNullable<Parameters<typeof hash>[1]>;

/**
 * Argon2id. The dependency exposes this as an ambient const enum, which
 * `verbatimModuleSyntax` cannot import as a value; 2 is Argon2id in its API.
 */
const ARGON2ID = 2 as NonNullable<HashOptions["algorithm"]>;

/**
 * Argon2id parameters. Kept explicit so a library upgrade cannot silently
 * weaken hashes. Tune only with a migration plan: old hashes keep verifying
 * because the parameters are encoded in the hash itself.
 */
const OPTIONS: HashOptions = {
  algorithm: ARGON2ID,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/** A malformed or foreign hash is a failed login, never a crash. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
