#!/usr/bin/env bash
# Runs the security suite against a THROWAWAY test server
# (127.0.0.1:3927, temp db with two test households).
# Prereq: `npm run build`. Does not require a live app server and never
# reads .owner-credentials unless DF_LIVE_OWNER_TESTS=1 is set.
set -uo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP"
TMP="$(mktemp -d /tmp/df-sectest-XXXXXX)"
export T_PW_A="$(openssl rand -base64 18)" T_PW_B="$(openssl rand -base64 18)"
TESTENV=(DF_DATA_DIR="$TMP" DF_DB_PATH="$TMP/test.db" DF_UPLOADS_DIR="$TMP/uploads" DF_SESSION_SECRET="$(openssl rand -base64 48)")

echo "== seed throwaway test db: $TMP/test.db"
env "${TESTENV[@]}" npx tsx scripts/seed-test-db.ts || exit 1

echo "== start test server 127.0.0.1:3927 (DF_TEST_MODE=1, temp db)"
if ss -ltn | grep -qE ':3927\b'; then echo "port 3927 busy; aborting"; exit 1; fi
setsid env "${TESTENV[@]}" DF_TEST_MODE=1 npx next start -H 127.0.0.1 -p 3927 > "$TMP/server.log" 2>&1 &
TPID=$!
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:3927/login && break; sleep 0.5; done

echo "== security suite"
node scripts/test-security.mjs
RC=$?

echo
echo "== test server must listen on 127.0.0.1 only"
ss -ltnp | grep -E ':3927\b' || true
if ss -ltn | grep -E ':3927\b' | grep -vq '127.0.0.1:3927'; then echo "FAIL  [listen] :3927 bound beyond 127.0.0.1"; RC=1; else echo "PASS  [listen] :3927 bound to 127.0.0.1 only"; fi

kill -- -"$TPID" 2>/dev/null; wait "$TPID" 2>/dev/null; sleep 1
ss -ltn | grep -qE ':3927\b' && echo "WARN test server still listening" || echo "test server stopped"
rm -rf "$TMP"
echo "== done (exit $RC); throwaway test db removed"
exit $RC
