/**
 * Throws if a production server would serve local API mocks. A staging or
 * demo deploy that knowingly needs them sets ALLOW_MOCKS_IN_PRODUCTION=true;
 * mocked panels still carry the "Mock data" outline there.
 */
export function assertNoProductionMocks(env: Record<string, string | undefined>): void {
  const mocks = env.NEXT_PUBLIC_API_MOCKS;
  if (
    env.NODE_ENV === "production" &&
    mocks &&
    mocks !== "none" &&
    env.ALLOW_MOCKS_IN_PRODUCTION !== "true"
  ) {
    throw new Error(
      `NEXT_PUBLIC_API_MOCKS="${mocks}" is set on a production server. ` +
        "Unset it, or set ALLOW_MOCKS_IN_PRODUCTION=true for a staging or demo deploy.",
    );
  }
}
