/**
 * Signed session cookie helpers usable from BOTH the Edge middleware (Web Crypto)
 * and Node route handlers. Cookie value = `${token}.${base64url(HMAC-SHA256(secret, token))}`.
 */
export const SESSION_COOKIE = "df_session";

function b64url(bytes: ArrayBuffer): string {
  const bin = String.fromCharCode(...Array.from(new Uint8Array(bytes)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sessionSecret(): string | null {
  const s = process.env.DF_SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

async function hmac(secret: string, msg: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

export async function signToken(token: string): Promise<string> {
  const secret = sessionSecret();
  if (!secret) throw new Error("DF_SESSION_SECRET missing (see .env)");
  return `${token}.${await hmac(secret, token)}`;
}

/** Returns the raw token if the signature is valid, else null. Constant-time compare. */
export async function verifySignedCookie(value: string | undefined | null): Promise<string | null> {
  if (!value) return null;
  const secret = sessionSecret();
  if (!secret) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const token = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  const expected = await hmac(secret, token);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? token : null;
}
