import { z } from "zod";

/** Unpadded base64url, as used for keys, signatures and pseudonyms. */
export const Base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/, "must be unpadded base64url");

/** Lowercase hex SHA-256 digest. */
export const Sha256Hex = z.string().regex(/^[0-9a-f]{64}$/, "must be a lowercase hex SHA-256");

export const IsoDateTime = z.iso.datetime({ offset: true });

/** Election day, e.g. "2027-01-16". */
export const ElectionDate = z.iso.date();

export const Id = z.uuid();

/** Public half of a device signing key (WebCrypto ECDSA P-256, exported as JWK). */
export const EcP256PublicJwk = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: Base64Url,
  y: Base64Url,
});
export type EcP256PublicJwk = z.infer<typeof EcP256PublicJwk>;

export const LatLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof LatLng>;

/** Cursor pagination used by every list endpoint. */
export const PageQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export function page<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });
}
