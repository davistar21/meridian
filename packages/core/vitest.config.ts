import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // RSA key generation (blind signatures, escrow) can take several seconds
    // on a loaded laptop; the 5 s default made these tests flaky.
    testTimeout: 30_000,
  },
});
