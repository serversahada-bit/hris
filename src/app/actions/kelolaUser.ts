"use server";

import db from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getMenuDicentang, getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { ROLE_LABEL, isMenuKey, normalizeRole, type Role } from "@/lib/menus";
import {
  bolehAturAksesPenuh,
  bolehKelola,
  bolehUbahRole,
  gabungMenu,
  roleYangBolehDibuat,
  type Aktor,
  type TargetUser,
} from "@/lib/aksesRules";

type Hasil = { success?: boolean; error?: string };

type TargetRow = { id: number; role: string | null; akses_penuh: number; sesi_versi: number };

async function getAktor(): Promise<Aktor | null> {
  const user = await getUserDenganAkses("kelola_user");
  return user ? { id: user.id, role: user.role, menus: user.menus } : null;
}

async function getTarget(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [rows] = await db.query("SELECT id, role, akses_penuh, sesi_versi FROM admins WHERE id = ? LIMIT 1", [id]);
  const row = (rows as TargetRow[])[0];
  if (!row) return null;
  return { ...row, role: normalizeRole(row.role) };
}

async function emailDipakai(email: string, kecualiId: number) {
  const [rows] = await db.query("SELECT id FROM admins WHERE email = ? AND id <> ? LIMIT 1", [email, kecualiId]);
  return (rows as { id: number }[]).length > 0;
}

function pesanError(prefix: string, error: unknown): Hasil {
  console.error(prefix, error);
  return { error: `${prefix}: ${error instanceof Error ? error.message : "Unknown error"}` };
}

/** Tambah (id = 0) atau edit user beserta centang menunya. */
export async function simpanUser(formData: FormData): Promise<Hasil> {
  const aktor = await getAktor();
  if (!aktor) return { error: PESAN_TANPA_AKSES };

  const id = Number(formData.get("id") ?? 0);
  const nama = String(formData.get("nama") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const roleDiminta = String(formData.get("role") ?? "") as Role;
  const aksesPenuhDiminta = formData.get("akses_penuh") === "1";
  const menuDiminta = formData.getAll("menu").map(String).filter(isMenuKey);

  if (!nama || !email) return { error: "Nama dan email wajib diisi." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Format email tidak valid." };
  if (nama.length > 100 || email.length > 100) return { error: "Nama/email maksimal 100 karakter." };

  try {
    if (await emailDipakai(email, id > 0 ? id : 0)) return { error: "Email sudah dipakai user lain." };

    if (id > 0) {
      const target = await getTarget(id);
      if (!target) return { error: "User tidak ditemukan." };
      const targetUser: TargetUser = { id: target.id, role: target.role };
      if (!bolehKelola(aktor, targetUser)) return { error: "Anda tidak boleh mengubah user ini." };

      const role: Role =
        bolehUbahRole(aktor, targetUser) && (roleDiminta === "admin" || roleDiminta === "staff") ? roleDiminta : target.role;
      // Akses penuh hanya untuk Admin & hanya diatur Super Admin; Staff selalu 0.
      const aksesPenuh =
        role !== "admin" ? false : bolehAturAksesPenuh(aktor, role) ? aksesPenuhDiminta : Boolean(target.akses_penuh);
      const menuBaru = aksesPenuh ? null : gabungMenu(aktor, role, await getMenuDicentang(id), menuDiminta);

      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query(
          "UPDATE admins SET nama = ?, email = ?, role = ?, akses_penuh = ?, updated_at = NOW() WHERE id = ?",
          [nama, email, ROLE_LABEL[role], aksesPenuh ? 1 : 0, id]
        );
        // Akses penuh: centang lama dibiarkan, supaya kembali dipakai kalau nanti dibatasi lagi.
        if (menuBaru) {
          await conn.query("DELETE FROM admin_menu_akses WHERE admin_id = ?", [id]);
          if (menuBaru.length > 0) {
            await conn.query("INSERT INTO admin_menu_akses (admin_id, menu_key) VALUES ?", [menuBaru.map((k) => [id, k])]);
          }
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }

      revalidatePath("/kelola_user");
      return { success: true };
    }

    // User baru.
    if (!roleYangBolehDibuat(aktor).includes(roleDiminta)) return { error: "Role tidak valid." };
    const password = String(formData.get("password") ?? "");
    if (password.length < 6) return { error: "Password minimal 6 karakter." };

    const aksesPenuh = bolehAturAksesPenuh(aktor, roleDiminta) && aksesPenuhDiminta;
    const menuBaru = aksesPenuh ? [] : gabungMenu(aktor, roleDiminta, [], menuDiminta);

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query(
        "INSERT INTO admins (nama, email, password, role, is_aktif, akses_penuh, created_by) VALUES (?, ?, ?, ?, 1, ?, ?)",
        [nama, email, await hashPassword(password), ROLE_LABEL[roleDiminta], aksesPenuh ? 1 : 0, aktor.id]
      );
      const newId = (result as { insertId: number }).insertId;
      if (menuBaru.length > 0) {
        await conn.query("INSERT INTO admin_menu_akses (admin_id, menu_key) VALUES ?", [menuBaru.map((k) => [newId, k])]);
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }

    revalidatePath("/kelola_user");
    return { success: true };
  } catch (error) {
    return pesanError("Gagal menyimpan user", error);
  }
}

/** Reset password oleh Super Admin/Admin. Sesi user tersebut di semua perangkat langsung gugur. */
export async function resetPasswordUser(formData: FormData): Promise<Hasil> {
  const aktor = await getAktor();
  if (!aktor) return { error: PESAN_TANPA_AKSES };

  const id = Number(formData.get("id") ?? 0);
  const password = String(formData.get("password") ?? "");
  const konfirmasi = String(formData.get("konfirmasi") ?? "");
  if (password.length < 6) return { error: "Password minimal 6 karakter." };
  if (password !== konfirmasi) return { error: "Konfirmasi password tidak cocok." };

  try {
    const target = await getTarget(id);
    if (!target) return { error: "User tidak ditemukan." };
    if (!bolehKelola(aktor, { id: target.id, role: target.role })) return { error: "Anda tidak boleh mengubah user ini." };

    await db.query("UPDATE admins SET password = ?, sesi_versi = sesi_versi + 1, updated_at = NOW() WHERE id = ?", [
      await hashPassword(password),
      id,
    ]);
    revalidatePath("/kelola_user");
    return { success: true };
  } catch (error) {
    return pesanError("Gagal reset password", error);
  }
}

/** Nonaktifkan (tidak bisa login, sesi langsung gugur) atau aktifkan kembali. User tidak pernah dihapus. */
export async function setStatusUser(formData: FormData): Promise<Hasil> {
  const aktor = await getAktor();
  if (!aktor) return { error: PESAN_TANPA_AKSES };

  const id = Number(formData.get("id") ?? 0);
  const aktif = formData.get("aktif") === "1";

  try {
    const target = await getTarget(id);
    if (!target) return { error: "User tidak ditemukan." };
    if (!bolehKelola(aktor, { id: target.id, role: target.role })) return { error: "Anda tidak boleh mengubah user ini." };

    await db.query(
      aktif
        ? "UPDATE admins SET is_aktif = 1, updated_at = NOW() WHERE id = ?"
        : "UPDATE admins SET is_aktif = 0, sesi_versi = sesi_versi + 1, updated_at = NOW() WHERE id = ?",
      [id]
    );
    revalidatePath("/kelola_user");
    return { success: true };
  } catch (error) {
    return pesanError("Gagal mengubah status user", error);
  }
}
