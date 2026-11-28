/** Shared settings for integration tests. Override with real env vars in CI. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://meridian:meridian@localhost:54321/meridian_test";
