"use server";

import { revalidatePath } from "next/cache";
import { PESAN_TANPA_AKSES, getUserDenganAkses } from "@/lib/auth";
import db from "@/lib/db";
import { UCAPAN_MAX, ensureUcapanUltahTables } from "@/lib/ucapanUltahDb";
import { normalisasiJamKirim } from "@/lib/ucapanUltahJam";

const PATH = "/ucapan_ultah";

export async function saveUcapanOtomatis(formData: FormData) {
  const user = await getUserDenganAkses("ucapan_ultah");
  if (!user) return { error: PESAN_TANPA_AKSES };

  const id = Number(formData.get("id") ?? 0);
  const karyawanId = Number(formData.get("karyawan_id") ?? 0);
  const komentar = String(formData.get("komentar") ?? "").trim();
  const isAktif = formData.get("is_aktif") === "1" ? 1 : 0;
  const jamKirim = normalisasiJamKirim(`${formData.get("jam_kirim_jam") ?? ""}:${formData.get("jam_kirim_menit") ?? ""}`);

  if (!komentar) return { error: "Ucapan wajib diisi." };
  if (komentar.length > UCAPAN_MAX) return { error: `Ucapan maksimal ${UCAPAN_MAX} karakter.` };
  if (!jamKirim) return { error: "Jam kirim tidak valid. Pilih jam 00:00–23:55 (kelipatan 5 menit)." };

  try {
    await ensureUcapanUltahTables();

    if (id > 0) {
      // Pengirim tidak diganti saat edit: riwayat ucapannya tetap milik karyawan yang sama.
      // Jam dimajukan ke jam yang sudah lewat → ucapan hari ini menyusul di cron berikutnya;
      // ucapan yang sudah terkirim hari ini tidak dikirim ulang.
      await db.query(
        "UPDATE ucapan_ultah_otomatis SET komentar = ?, jam_kirim = ?, is_aktif = ?, updated_by = ?, updated_at = NOW() WHERE id = ?",
        [komentar, `${jamKirim}:00`, isAktif, user.id, id]
      );
    } else {
      if (!karyawanId) return { error: "Pilih karyawan pengirim." };
      const [karyawan] = await db.query(
        "SELECT id FROM karyawan WHERE id = ? AND status_karyawan != 'Non-Aktif' LIMIT 1",
        [karyawanId]
      );
      if ((karyawan as unknown[]).length === 0) return { error: "Karyawan tidak ditemukan atau sudah Non-Aktif." };

      const [ada] = await db.query("SELECT id FROM ucapan_ultah_otomatis WHERE karyawan_id = ? LIMIT 1", [karyawanId]);
      if ((ada as unknown[]).length > 0) return { error: "Karyawan ini sudah ada di daftar. Edit ucapannya dari daftar." };

      await db.query(
        "INSERT INTO ucapan_ultah_otomatis (karyawan_id, komentar, jam_kirim, is_aktif, updated_by) VALUES (?, ?, ?, ?, ?)",
        [karyawanId, komentar, `${jamKirim}:00`, isAktif, user.id]
      );
    }

    revalidatePath(PATH);
    return { success: true };
  } catch (error) {
    console.error("Failed to save ucapan ultah otomatis:", error);
    return { error: "Gagal menyimpan pengaturan ucapan." };
  }
}

export async function deleteUcapanOtomatis(formData: FormData) {
  const user = await getUserDenganAkses("ucapan_ultah");
  if (!user) return { error: PESAN_TANPA_AKSES };

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Data tidak valid." };

  try {
    await ensureUcapanUltahTables();
    // Ucapan yang sudah terkirim & riwayatnya tidak ikut dihapus.
    await db.query("DELETE FROM ucapan_ultah_otomatis WHERE id = ?", [id]);
    revalidatePath(PATH);
    return { success: true };
  } catch (error) {
    console.error("Failed to delete ucapan ultah otomatis:", error);
    return { error: "Gagal menghapus pengirim." };
  }
}

/** Hapus satu ucapan otomatis yang sudah tampil di Great. Tidak dikirim ulang (riwayatnya ditandai Dihapus). */
export async function hapusUcapanTerkirim(formData: FormData) {
  const user = await getUserDenganAkses("ucapan_ultah");
  if (!user) return { error: PESAN_TANPA_AKSES };

  const logId = Number(formData.get("id") ?? 0);
  if (!logId) return { error: "Data tidak valid." };

  try {
    await ensureUcapanUltahTables();
    const [rows] = await db.query(
      "SELECT pengirim_id, penerima_id, ucapan_id FROM ucapan_ultah_otomatis_log WHERE id = ? AND status = 'terkirim' LIMIT 1",
      [logId]
    );
    const log = (rows as { pengirim_id: number; penerima_id: number; ucapan_id: number | null }[])[0];
    if (!log) return { error: "Ucapan tidak ditemukan atau sudah dihapus." };

    if (log.ucapan_id) {
      await db.query("DELETE FROM ucapan_ultah WHERE id = ? AND pengirim_id = ? AND penerima_id = ?", [
        log.ucapan_id,
        log.pengirim_id,
        log.penerima_id,
      ]);
    }
    await db.query(
      "UPDATE ucapan_ultah_otomatis_log SET status = 'dihapus', keterangan = ?, updated_at = NOW() WHERE id = ?",
      [`Dihapus oleh ${user.nama}`.slice(0, 255), logId]
    );

    revalidatePath(PATH);
    return { success: true };
  } catch (error) {
    console.error("Failed to delete ucapan ultah terkirim:", error);
    return { error: "Gagal menghapus ucapan." };
  }
}
