"use client";

import { setNonce } from "get-nonce";

/**
 * Radix's Dialog, Sheet, Select and menus lock page scroll by injecting a
 * <style> tag (react-remove-scroll). Under our strict CSP that tag needs this
 * request's nonce, which react-style-singleton reads through get-nonce.
 * Rendered once, first thing in <body>, before any of those components mount.
 */
export function CspNonce({ nonce }: { nonce: string | undefined }) {
  if (nonce) setNonce(nonce);
  return null;
}
