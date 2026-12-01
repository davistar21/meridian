import { beforeEach, describe, expect, it } from "vitest";
import {
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  resetLoginRateLimits,
} from "./rate-limit";

const START = 1_700_000_000_000;
const KEY = "analyst@demo.meridian";

describe("login rate limiting", () => {
  beforeEach(resetLoginRateLimits);

  it("allows the first attempts", () => {
    expect(checkLoginRateLimit(KEY, START).allowed).toBe(true);
    recordLoginFailure(KEY, START);
    expect(checkLoginRateLimit(KEY, START).allowed).toBe(true);
  });

  it("blocks after the configured number of failures", () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) recordLoginFailure(KEY, START);
    const state = checkLoginRateLimit(KEY, START);
    expect(state.allowed).toBe(false);
    expect(state.retryAfterSeconds).toBe(LOGIN_WINDOW_MS / 1000);
  });

  it("forgets failures after the window", () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) recordLoginFailure(KEY, START);
    expect(checkLoginRateLimit(KEY, START + LOGIN_WINDOW_MS).allowed).toBe(true);
  });

  it("isolates emails", () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) recordLoginFailure(KEY, START);
    expect(checkLoginRateLimit("other@demo.meridian", START).allowed).toBe(true);
  });

  it("clears on a successful login", () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) recordLoginFailure(KEY, START);
    clearLoginFailures(KEY);
    expect(checkLoginRateLimit(KEY, START).allowed).toBe(true);
  });
});
