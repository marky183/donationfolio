# Testing DonationFolio

```bash
npm run typecheck && npm run lint && npm run build
npm run test:security
```

`npm run test:security` (`scripts/run-security-tests.sh`):

1. Creates a throwaway database in `/tmp/df-sectest-*` with two fictional households (Alice and Bob) and random test passwords that are never printed.
2. Starts a test server on `127.0.0.1:3927` with `DF_TEST_MODE=1` (the test clock header is only honored in that mode).
3. Runs `scripts/test-security.mjs` against that server: unauthenticated routes return 401, stale invite codes cannot create an account, households cannot read each other's gifts, uploads are type-checked, and year/date rules hold.
4. Confirms the test server is bound to `127.0.0.1` only, then deletes the temp database.

It does not read `.owner-credentials` or your local `data/` database unless you explicitly set `DF_LIVE_OWNER_TESTS=1`.

The older JSON-era smoke scripts in `scripts/legacy/` no longer apply to the SQLite app and are kept only as history.
