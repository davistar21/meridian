/**
 * RFC 8785 JSON Canonicalization Scheme (JCS): one exact byte form for any
 * JSON value, so a signature made on the phone verifies on the server and in
 * the offline verifier.
 *
 * - Object keys sorted by UTF-16 code units (JavaScript's default sort).
 * - Numbers in ECMAScript form (what JSON.stringify already does); NaN/Infinity rejected.
 * - Strings escaped as JSON.stringify does; lone surrogates rejected.
 * - Stricter than JSON.stringify: no undefined in arrays, no Dates/Maps/class instances,
 *   no toJSON. Object properties that are undefined are skipped, like JSON.stringify.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("JCS: numbers must be finite");
    return JSON.stringify(value);
  }
  if (typeof value === "string") return canonicalString(value);
  if (Array.isArray(value)) {
    return `[${value
      .map((item) => {
        if (item === undefined) throw new TypeError("JCS: undefined in array");
        return canonicalJson(item);
      })
      .join(",")}]`;
  }
  if (typeof value === "object" && isPlainObject(value)) {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${canonicalString(k)}:${canonicalJson(record[k])}`).join(",")}}`;
  }
  throw new TypeError(`JCS: unsupported value of type ${typeof value}`);
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function canonicalString(text: string): string {
  if (LONE_SURROGATE.test(text)) throw new TypeError("JCS: string has a lone surrogate");
  return JSON.stringify(text);
}

function isPlainObject(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
