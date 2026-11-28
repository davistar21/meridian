import "server-only";
import { env } from "../env";
import { createDb, type Db } from "./connect";

export type { Db } from "./connect";

// Reuse one pool across Next.js hot reloads in development.
const globalForDb = globalThis as unknown as { __meridianDb?: ReturnType<typeof createDb> };

/** The app's shared connection pool. Services take a `Db` argument so tests can pass their own. */
export function getDb(): Db {
  globalForDb.__meridianDb ??= createDb(env().DATABASE_URL);
  return globalForDb.__meridianDb.db;
}
