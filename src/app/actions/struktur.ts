"use server";

import { getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import db from "@/lib/db";
import { revalidatePath } from "next/cache";
import { normalisasiPangkat, tingkatPangkat } from "@/lib/pangkat";

type DataOrang = { id: number; nama: string; pangkat: string | null };

async function ambilOrang(id: number): Promise<DataOrang | null> {
  const [rows] = await db.query("SELECT id, nama, pangkat FROM karyawan WHERE id = ? LIMIT 1", [id]);
  return (rows as DataOrang[])[0] ?? null;
}

/** true kalau `anggotaId` ada di rantai atasan `managerId` (menjadikannya atasan akan membuat struktur berputar). */
async function membuatPutaran(anggotaId: number, managerId: number) {
  let current = managerId;
  const dilewati = new Set<number>();
  while (current && !dilewati.has(current)) {
    if (current === anggotaId) return true;
    dilewati.add(current);
    const [rows] = await db.query("SELECT manager_id FROM tim_saya WHERE anggota_id = ? LIMIT 1", [current]);
    current = (rows as { manager_id: number }[])[0]?.manager_id ?? 0;
  }
  return false;
}

/**
 * Atur atasan langsung (tabel tim_saya, satu atasan per karyawan). Dipakai untuk approval izin/lembur
 * dan untuk Badge Tim di Great (atasan melihat seluruh tim ke bawah).
 * Dikunci: Staff tidak bisa jadi atasan, tidak boleh atasan sendiri, struktur tidak boleh berputar.
 * Atasan berpangkat lebih rendah/sama tetap boleh (mis. SPV tanpa Manager di bawah Koordinator HC), hanya diberi peringatan.
 */
export async function setAtasanLangsung(anggotaId: number, managerId: number) {
  if (!(await getUserDenganAkses("hr_struktur"))) return { success: false, message: PESAN_TANPA_AKSES };
  try {
    if (!Number.isInteger(anggotaId) || anggotaId <= 0) {
      return { success: false, message: "Karyawan tidak valid." };
    }
    if (!Number.isInteger(managerId) || managerId < 0) {
      return { success: false, message: "Atasan tidak valid." };
    }
    if (managerId === anggotaId) {
      return { success: false, message: "Karyawan tidak boleh menjadi atasannya sendiri." };
    }

    const anggota = await ambilOrang(anggotaId);
    if (!anggota) return { success: false, message: "Karyawan tidak ditemukan." };

    let peringatan = "";
    if (managerId > 0) {
      const atasan = await ambilOrang(managerId);
      if (!atasan) return { success: false, message: "Atasan tidak ditemukan." };
      if (normalisasiPangkat(atasan.pangkat) === "Staff") {
        return { success: false, message: `${atasan.nama} berpangkat Staff, tidak bisa menjadi atasan.` };
      }
      if (await membuatPutaran(anggotaId, managerId)) {
        return {
          success: false,
          message: `${atasan.nama} adalah bawahan ${anggota.nama} (langsung atau tidak langsung). Struktur tidak boleh berputar.`,
        };
      }
      const tAtasan = tingkatPangkat(atasan.pangkat);
      const tAnggota = tingkatPangkat(anggota.pangkat);
      if (tAtasan > 0 && tAnggota > 0 && tAtasan <= tAnggota) {
        peringatan = ` Catatan: pangkat atasan (${normalisasiPangkat(atasan.pangkat)}) tidak lebih tinggi dari ${anggota.nama} (${normalisasiPangkat(anggota.pangkat)}).`;
      }
    }

    // Satu karyawan hanya punya satu atasan langsung.
    await db.query(`DELETE FROM tim_saya WHERE anggota_id = ?`, [anggotaId]);

    if (managerId > 0) {
      await db.query(`INSERT INTO tim_saya (manager_id, anggota_id, created_at) VALUES (?, ?, NOW())`, [managerId, anggotaId]);
      revalidatePath("/hr_struktur");
      return { success: true, message: "Atasan berhasil diperbarui." + peringatan, peringatan: Boolean(peringatan) };
    }

    revalidatePath("/hr_struktur");
    return { success: true, message: "Atasan dihapus. Karyawan sekarang tidak punya atasan." };
  } catch (error: any) {
    console.error("Error in setAtasanLangsung:", error);
    return { success: false, message: "Gagal menyimpan data tim. Error: " + error.message };
  }
}
