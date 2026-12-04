import { assertNoProductionMocks } from "./lib/api/production-guard";

/**
 * Runs once when a Next.js server starts. A production server refuses to
 * start with local API mocks switched on, so fake data can't ship by accident.
 */
export function register() {
  assertNoProductionMocks(process.env);
}
