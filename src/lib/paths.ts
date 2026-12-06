import path from "path";

/** Runtime paths. DF_DATA_DIR / DF_DB_PATH / DF_UPLOADS_DIR let tests use a throwaway db. */
export const ROOT = path.join(process.cwd());
export const DATA_DIR = process.env.DF_DATA_DIR || path.join(ROOT, "data");
export const DB_PATH = process.env.DF_DB_PATH || path.join(DATA_DIR, "donationfolio.db");
export const UPLOADS_DIR = process.env.DF_UPLOADS_DIR || path.join(ROOT, "uploads");
/** Legacy JSON store (pre-2026-10-19). Only read by scripts/migrate-json-to-sqlite.ts. */
export const LEGACY_STORE_PATH = path.join(DATA_DIR, "store.json");
