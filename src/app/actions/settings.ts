"use server";

import db from "@/lib/db";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/session";

export async function updateProfile(formData: FormData) {
  const user = await getUserDenganAkses();
  if (!user) {
    return { error: PESAN_TANPA_AKSES };
  }

  const nama = String(formData.get("nama") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();

  if (!nama || !email) {
    return { error: "Nama dan email wajib diisi." };
  }

  try {
    const [existing] = await db.query(
      "SELECT id FROM admins WHERE email = ? AND id <> ?",
      [email, user.id]
    );
    if ((existing as { id: number }[]).length > 0) {
      return { error: "Email sudah dipakai user lain." };
    }

    await db.query("UPDATE admins SET nama = ?, email = ?, updated_at = NOW() WHERE id = ?", [nama, email, user.id]);
    // Nama di topbar dibaca dari DB lewat layout.
    revalidatePath("/", "layout");

    return { success: true, nama };
  } catch (error) {
    console.error("Failed to update admin profile:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal menyimpan profil: ${message}` };
  }
}

export async function changePassword(formData: FormData) {
  const user = await getUserDenganAkses();
  if (!user) {
    return { error: PESAN_TANPA_AKSES };
  }

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!currentPassword || !newPassword || !confirmPassword) {
    return { error: "Semua kolom password wajib diisi." };
  }
  if (newPassword.length < 6) {
    return { error: "Password baru minimal 6 karakter." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "Konfirmasi password baru tidak cocok." };
  }

  try {
    const [rows] = await db.query("SELECT password, sesi_versi FROM admins WHERE id = ?", [user.id]);
    const adminRows = rows as { password: string | null; sesi_versi: number }[];
    if (adminRows.length !== 1) {
      return { error: "Akun tidak ditemukan." };
    }

    const { valid } = await verifyPassword(currentPassword, adminRows[0].password);
    if (!valid) {
      return { error: "Password saat ini salah." };
    }

    // Ganti password: sesi di perangkat lain gugur, sesi di perangkat ini diperbarui supaya tetap login.
    const versiBaru = Number(adminRows[0].sesi_versi) + 1;
    await db.query("UPDATE admins SET password = ?, sesi_versi = ?, updated_at = NOW() WHERE id = ?", [
      await hashPassword(newPassword),
      versiBaru,
      user.id,
    ]);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, createSessionToken(user.id, versiBaru), sessionCookieOptions);

    return { success: true };
  } catch (error) {
    console.error("Failed to change admin password:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal mengubah password: ${message}` };
  }
}
