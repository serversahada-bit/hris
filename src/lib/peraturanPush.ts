import db from "./db";
import "server-only";
import type { ResultSetHeader } from "mysql2";
import { PushBroadcastError, sendPushPerPerangkat, type PushPayload } from "./push";
import { nowWibDb } from "./pengumumanDb";
import { getPenerimaIds, getSasaran } from "./sasaran";
import { isSemua } from "./sasaranShared";

type TerbitRow = { id: number; judul: string };

export type HasilPushPeraturan = { jumlah: number; judul: string[]; error?: string };

function payloadDokumen(judul: string[]): PushPayload {
  return {
    title: judul.length === 1 ? "📄 Dokumen Baru di Peraturan Perusahaan" : `📄 ${judul.length} Dokumen Baru di Peraturan Perusahaan`,
    body: `${judul.join(", ")}\nWajib dibaca sebelum absen.`,
    url: "/dashboard",
  };
}

/**
 * Kirim push untuk dokumen peraturan yang terbit_at-nya (WIB) sudah tiba tapi belum di-push. Tiap karyawan
 * mendapat satu notifikasi berisi dokumen yang menyasar dirinya (dokumen untuk Semua = semua perangkat),
 * jadi dokumen yang terbit bersamaan jam 15:00 cukup satu notifikasi. Dipanggil cron (/api/cron/push-pengumuman).
 * Tiap baris diklaim dulu lewat UPDATE ... WHERE push_terkirim_at IS NULL supaya cron yang jalan bersamaan
 * tidak mengirim dobel. Push yang gagal tidak diulang otomatis.
 */
export async function kirimPushPeraturanTerbit(): Promise<HasilPushPeraturan | null> {
  const now = nowWibDb();
  const [rows] = await db.query(
    `SELECT id, judul FROM peraturan_perusahaan
     WHERE terbit_at IS NOT NULL AND terbit_at <= ? AND push_terkirim_at IS NULL
     ORDER BY terbit_at ASC, id ASC`,
    [now]
  );

  const dokumen: { judul: string; penerima: Set<number> | null }[] = [];
  for (const row of rows as TerbitRow[]) {
    const [claim] = await db.query(
      "UPDATE peraturan_perusahaan SET push_terkirim_at = ? WHERE id = ? AND push_terkirim_at IS NULL",
      [now, row.id]
    );
    if ((claim as ResultSetHeader).affectedRows !== 1) continue;
    const sasaran = await getSasaran("peraturan", row.id);
    dokumen.push({ judul: row.judul, penerima: isSemua(sasaran) ? null : await getPenerimaIds("peraturan", row.id) });
  }
  if (dokumen.length === 0) return null;
  const judul = dokumen.map((d) => d.judul);

  try {
    await sendPushPerPerangkat((karyawanId) => {
      const milikKaryawan = dokumen
        .filter((d) => d.penerima === null || (karyawanId !== null && d.penerima.has(karyawanId)))
        .map((d) => d.judul);
      return milikKaryawan.length > 0 ? payloadDokumen(milikKaryawan) : null;
    }, "Belum ada karyawan sasaran yang mengaktifkan notifikasi di Great.");
    return { jumlah: judul.length, judul };
  } catch (error) {
    console.error("[Peraturan] Gagal mengirim push dokumen terbit:", error);
    const message = error instanceof PushBroadcastError ? error.message : "Gagal mengirim notifikasi.";
    return { jumlah: judul.length, judul, error: message };
  }
}

/** Push ke karyawan yang baru masuk sasaran dokumen yang sudah terbit (setelah HC mengubah sasaran). */
export async function kirimPushPeraturanKePenerimaBaru(judul: string, hanyaUntuk: Set<number>) {
  if (hanyaUntuk.size === 0) return;
  await sendPushPerPerangkat(
    (karyawanId) => (karyawanId !== null && hanyaUntuk.has(karyawanId) ? payloadDokumen([judul]) : null),
    "Karyawan yang baru ditambahkan belum mengaktifkan notifikasi di Great."
  );
}
