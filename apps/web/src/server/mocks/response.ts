import "server-only";

export const MOCK_HEADER = "x-meridian-mock";

/**
 * Every fixture-backed response carries x-meridian-mock: 1 so the frontend
 * (and anyone testing) can tell it apart from a real service. Delete the
 * header when the endpoint is replaced.
 */
export function mockJson(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set(MOCK_HEADER, "1");
  return Response.json(body, { ...init, headers });
}
