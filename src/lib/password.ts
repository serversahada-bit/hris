import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const PREFIX = "scrypt$";
const KEYLEN = 64;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEYLEN);
  return `${PREFIX}${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/**
 * Cocokkan password dengan nilai kolom admins.password.
 * Password polos (data lama, atau diisi manual di phpMyAdmin saat darurat) tetap diterima,
 * dan `perluHash` = true supaya pemanggil menyimpan ulang versi hash-nya.
 */
export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return { valid: false, perluHash: false };

  if (stored.startsWith(PREFIX)) {
    const [saltB64, hashB64] = stored.slice(PREFIX.length).split("$");
    if (!saltB64 || !hashB64) return { valid: false, perluHash: false };
    const expected = Buffer.from(hashB64, "base64url");
    const actual = await scryptAsync(password, Buffer.from(saltB64, "base64url"), expected.length || KEYLEN);
    return { valid: expected.length > 0 && timingSafeEqual(expected, actual), perluHash: false };
  }

  // Bandingkan digest supaya panjang sama & waktu konstan.
  const a = createHash("sha256").update(password).digest();
  const b = createHash("sha256").update(stored).digest();
  const valid = timingSafeEqual(a, b);
  return { valid, perluHash: valid };
}
