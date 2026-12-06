#!/usr/bin/env bash
# Local backup of the DonationFolio db + uploads. Keeps the newest 14 copies.
# Usage: scripts/backup.sh
# Output: $DF_BACKUP_DIR/df-YYYY-MM-DD_HHMM/{donationfolio.db,uploads.tar.gz}
# DF_BACKUP_DIR defaults to ./backups under the app root.
set -euo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"
DEST_ROOT="${DF_BACKUP_DIR:-$APP/backups}"
KEEP="${DF_BACKUP_KEEP:-14}"
STAMP="$(TZ=America/Denver date +%Y-%m-%d_%H%M)"
DEST="$DEST_ROOT/df-$STAMP"
mkdir -p "$DEST"
chmod 700 "$DEST_ROOT" "$DEST"
cd "$APP"
# Consistent online snapshot via SQLite's backup API (safe while the server runs)
node -e '
const D=require("better-sqlite3");
const src=new D(process.argv[1],{readonly:true});
src.backup(process.argv[2]).then(()=>{src.close();}).catch(e=>{console.error(e);process.exit(1)});
' "$APP/data/donationfolio.db" "$DEST/donationfolio.db"
tar -czf "$DEST/uploads.tar.gz" -C "$APP" uploads
chmod 600 "$DEST"/*
ls -1dt "$DEST_ROOT"/df-* 2>/dev/null | tail -n +"$((KEEP+1))" | xargs -r rm -rf --
echo "$(TZ=America/Denver date '+%F %T %Z') backup ok -> $DEST ($(du -sh "$DEST" | cut -f1)); kept $(ls -1d "$DEST_ROOT"/df-* | wc -l)"
