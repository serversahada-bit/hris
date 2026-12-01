"use server";

import db from "@/lib/db";
import { cookies } from "next/headers";
import { ensureAksesTables } from "@/lib/aksesDb";
import { hashPassword, verifyPassword } from "@/lib/password";
import { LEGACY_COOKIES, SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/session";

type LoginRow = {
  id: number;
  password: string | null;
  is_aktif: number;
  sesi_versi: number;
};

export async function doLogin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email dan password wajib diisi." };
  }

  try {
    await ensureAksesTables();
    const [rows] = await db.query(
      "SELECT id, password, is_aktif, sesi_versi FROM admins WHERE email = ? LIMIT 1",
      [email]
    );
    const row = (rows as LoginRow[])[0];
    if (!row) {
      return { error: "Email tidak terdaftar!" };
    }

    const { valid, perluHash } = await verifyPassword(password, row.password);
    if (!valid) {
      return { error: "Password salah!" };
    }
    if (!row.is_aktif) {
      return { error: "Akun ini dinonaktifkan. Hubungi Admin HRIS." };
    }

    // Password lama masih polos: simpan ulang dalam bentuk hash.
    if (perluHash) {
      await db.query("UPDATE admins SET password = ? WHERE id = ?", [await hashPassword(password), row.id]);
    }

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, createSessionToken(row.id, Number(row.sesi_versi)), sessionCookieOptions);
    for (const name of LEGACY_COOKIES) cookieStore.delete(name);

    return { success: true };
  } catch (error) {
    console.error("Login gagal:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal login: ${message}` };
  }
}

export async function doLogout() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  for (const name of LEGACY_COOKIES) cookieStore.delete(name);
}
