/** Shared settings for integration tests. Override with real env vars in CI. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://meridian:meridian@127.0.0.1:54321/meridian_test";
