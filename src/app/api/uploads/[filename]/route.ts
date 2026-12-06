import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { UPLOADS_DIR } from "@/lib/paths";
import { getAuth, unauthorized } from "@/lib/auth";
import { getUpload } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: { filename: string } }) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  const filename = path.basename(params.filename);
  if (filename !== params.filename || filename.includes("..")) {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }
  // Only files this household uploaded (tracked in the db) are served.
  const meta = getUpload(ctx.household.id, filename);
  if (!meta) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const data = await fs.readFile(path.join(UPLOADS_DIR, filename));
    return new NextResponse(data, {
      headers: {
        "Content-Type": meta.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
