import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { UPLOADS_DIR } from "@/lib/paths";
import { canWrite, forbidden, getAuth, unauthorized } from "@/lib/auth";
import { recordUpload } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

/** Identify by magic bytes, not by the client's filename or Content-Type. */
function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: ".jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: "image/png", ext: ".png" };
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) return { mime: "image/gif", ext: ".gif" };
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP")
    return { mime: "image/webp", ext: ".webp" };
  if (buf.length >= 12 && buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    if (["heic", "heix", "hevc", "mif1", "msf1", "heim", "heis"].includes(brand)) return { mime: "image/heic", ext: ".heic" };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: ".pdf" };
  return null;
}

export async function POST(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (!canWrite(ctx)) return forbidden("read-only member");

  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "File too large (max 15 MB)" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File too large (max 15 MB)" }, { status: 413 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);
  if (!kind) {
    return NextResponse.json({ error: "Only images (JPEG, PNG, WEBP, GIF, HEIC) or PDF" }, { status: 415 });
  }
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const filename = `${randomUUID()}${kind.ext}`;
  await fs.writeFile(path.join(UPLOADS_DIR, filename), buf, { mode: 0o600 });
  recordUpload({ filename, householdId: ctx.household.id, userId: ctx.user.id, mime: kind.mime, size: buf.length });
  return NextResponse.json({ filename, url: `/api/uploads/${filename}`, size: buf.length, mime: kind.mime });
}
