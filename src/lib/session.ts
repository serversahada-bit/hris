import { createHmac, timingSafeEqual } from "crypto";

// Cookie sesi bertanda tangan HMAC: isinya tidak rahasia (id user), tapi tidak bisa diubah tanpa SESSION_SECRET.
// Dipakai proxy.ts (cek cepat tanpa DB) dan lib/auth.ts (cek lengkap ke DB).

export const SESSION_COOKIE = "hris_session";
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60; // detik

/** Cookie lama sebelum sesi bertanda tangan; dihapus saat login/logout. */
export const LEGACY_COOKIES = ["admin_id", "admin_nama", "admin_role"];

export type SessionPayload = {
  /** admins.id */
  uid: number;
  /** admins.sesi_versi saat login; naik saat password di-reset/dinonaktifkan sehingga sesi lama gugur. */
  ver: number;
  /** Kedaluwarsa (epoch ms). */
  exp: number;
};

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET belum diisi (minimal 32 karakter) di environment.");
  }
  return secret;
}

function sign(data: string) {
  return createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function createSessionToken(uid: number, ver: number) {
  const payload: SessionPayload = { uid, ver, exp: Date.now() + SESSION_MAX_AGE * 1000 };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const [data, signature] = token.split(".");
  if (!data || !signature) return null;

  const expected = Buffer.from(sign(data));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SessionPayload;
    if (!Number.isInteger(payload.uid) || !Number.isInteger(payload.ver) || typeof payload.exp !== "number") return null;
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE,
};
