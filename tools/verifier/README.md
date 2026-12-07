# Meridian offline verifier

Checks a Meridian evidence pack with no network access and no Meridian server.

```sh
pnpm verify path/to/pack.zip                       # from the repo
node meridian-verify.mjs pack.zip                  # standalone file (pnpm --filter @meridian/verifier build)
pnpm verify pack.zip --official-keys keys.json     # also check stamps against the CSO's official list
pnpm verify pack.zip --json                        # machine-readable result
```

Exit code: `0` passed, `1` failed, `2` could not run.

## What it checks

1. **Files.** Every file matches its SHA-256 in `pack.json`. Nothing is missing, and nothing was added.
2. **Each report:**
   - the phone's signature over the manifest
   - the chain of fingerprints
   - every 2-second video piece, so it names the exact piece that was altered
   - the sensor log
   - the code name against its ward/day stamp (issuer key)
3. **Stamps.** It prints each stamp's serial code, the first 16 hex digits of its SHA-256. Compare these with the CSO's official list, or pass `--official-keys` and any stamp not on the list fails.
4. **Custody log entries.** Each entry's fingerprint matches its contents.

It also prints the zip's own SHA-256, for comparison with the `pack_built` and `pack_certified` entries in the custody log.

## Limits

- The pack holds only this incident's custody log entries. The check proves each entry is unaltered, not that none were left out.
- `analysis.json` is decision support and is not checked.
- Without `--official-keys`, a pack whose stamp and code names were all forged together would pass the code-name check. The serial codes are printed so a person can rule this out.

## TO-DO

- Browser page version. The checks in `src/verify.ts` avoid Node APIs so they can be reused.
- Publishing to npm (`npx meridian-verify`) is a team decision.
