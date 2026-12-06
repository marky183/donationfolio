#!/usr/bin/env bash
# Optional helper: run scripts/backup.sh every night at 02:00 America/Denver.
# Start (idempotent):  scripts/nightly-backup-loop.sh --daemon
# Stop:                kill "$(cat logs/backup-loop.pid)"
APP="$(cd "$(dirname "$0")/.." && pwd)"
PIDF="$APP/logs/backup-loop.pid"
LOG="$APP/logs/backup.log"
mkdir -p "$APP/logs"
if [[ "${1:-}" == "--daemon" ]]; then
  if [[ -f "$PIDF" ]] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then echo "backup loop already running (pid $(cat "$PIDF"))"; exit 0; fi
  setsid nohup "$0" --run >>"$LOG" 2>&1 < /dev/null &
  echo $! > "$PIDF"; echo "backup loop started (pid $!), log $LOG"; exit 0
fi
while true; do
  now=$(date +%s)
  next=$(TZ=America/Denver date -d "tomorrow 02:00" +%s)
  today2=$(TZ=America/Denver date -d "today 02:00" +%s)
  (( today2 > now )) && next=$today2
  sleep $(( next - now ))
  bash "$APP/scripts/backup.sh" || echo "$(date) backup FAILED"
done
