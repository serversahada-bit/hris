import db from "./db";
import "server-only";
import type { ResultSetHeader } from "mysql2";
import { toYmd, wibParts } from "./timezone";
import { JAM_KIRIM_DEFAULT } from "./ucapanUltahJam";
import { ulangTahunPada } from "./ulangTahun";

// Ucapan Ulang Tahun Otomatis: karyawan yang disetting di HRIS otomatis "mengirim" ucapannya ke setiap karyawan
// aktif yang berulang tahun, pada jam kirim masing-masing pengirim (WIB). Ucapan dimasukkan ke tabel ucapan_ultah (milik kartu ultah di
// Timeline Great / absen-main), jadi tampil persis seperti ucapan yang diketik manual.
// Dijalankan oleh cron /api/cron/push-pengumuman (Scheduled Task Coolify tiap 5 menit).

/** Batas panjang ucapan, sama dengan form ucapan manual di Great (api/ucapan_ultah). */
export const UCAPAN_MAX = 200;

/** Status baris log: proses (sedang dikirim) → terkirim / dilewati; terkirim → dihapus (dihapus admin HRIS). */
export type StatusLogUcapan = "proses" | "terkirim" | "dilewati" | "dihapus";

let ensured: Promise<void> | null = null;

export function ensureUcapanUltahTables() {
  ensured ??= migrate().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

async function migrate() {
  // Satu baris per karyawan pengirim.
  await db.query(`
    CREATE TABLE IF NOT EXISTS ucapan_ultah_otomatis (
      id INT AUTO_INCREMENT PRIMARY KEY,
      karyawan_id INT NOT NULL,
      komentar VARCHAR(${UCAPAN_MAX}) NOT NULL,
      jam_kirim TIME NOT NULL DEFAULT '${JAM_KIRIM_DEFAULT}:00',
      is_aktif TINYINT(1) NOT NULL DEFAULT 1,
      updated_by INT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL,
      UNIQUE KEY uniq_karyawan (karyawan_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // Tabel dari versi pertama (tanpa jam kirim): pengirim lama otomatis 05:00, sama seperti sebelumnya.
  // Cek lewat information_schema (bukan ADD COLUMN IF NOT EXISTS) supaya jalan di MariaDB lokal & MySQL 8 production.
  const [kolom] = await db.query(
    `SELECT COUNT(*) AS ada FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ucapan_ultah_otomatis' AND COLUMN_NAME = 'jam_kirim'`
  );
  if (!Number((kolom as { ada: number }[])[0]?.ada)) {
    await db.query(
      `ALTER TABLE ucapan_ultah_otomatis ADD COLUMN jam_kirim TIME NOT NULL DEFAULT '${JAM_KIRIM_DEFAULT}:00' AFTER komentar`
    );
  }

  // Satu baris per pengirim × penerima × tahun: penanda "sudah diproses" (mencegah ucapan ganda walau cron
  // jalan bersamaan atau ucapannya dihapus admin) sekaligus riwayat di menu HRIS.
  await db.query(`
    CREATE TABLE IF NOT EXISTS ucapan_ultah_otomatis_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      pengirim_id INT NOT NULL,
      penerima_id INT NOT NULL,
      tahun INT NOT NULL,
      tanggal DATE NOT NULL,
      status VARCHAR(20) NOT NULL,
      ucapan_id BIGINT NULL,
      komentar VARCHAR(${UCAPAN_MAX}) NULL,
      keterangan VARCHAR(255) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL,
      UNIQUE KEY uniq_pengirim_penerima_tahun (pengirim_id, penerima_id, tahun),
      KEY idx_tanggal (tanggal)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

/** Kondisi karyawan aktif, sama dengan kartu ultah di Great. */
const KARYAWAN_AKTIF_SQL = "status_karyawan != 'Non-Aktif'";

type KaryawanLahirRow = { id: number; nama: string; tanggal_lahir: string | null };

/** Karyawan aktif yang berulang tahun di tanggal `ymd` (WIB). */
export async function karyawanUltahPada(ymd: string) {
  const [rows] = await db.query(
    `SELECT id, nama, tanggal_lahir FROM karyawan
     WHERE ${KARYAWAN_AKTIF_SQL} AND tanggal_lahir IS NOT NULL AND tanggal_lahir <> ''`
  );
  return (rows as KaryawanLahirRow[]).filter((row) => ulangTahunPada(row.tanggal_lahir, ymd));
}

export type HasilUcapanOtomatis = {
  tanggal: string;
  /** Jam WIB saat cron berjalan (HH:MM). */
  jam: string;
  /** Pengirim aktif yang jam kirimnya sudah tiba hari ini. */
  pengirim: number;
  penerima: number;
  terkirim: number;
  dilewati: number;
  gagal: number;
  keterangan?: string;
};

/**
 * Kirim ucapan otomatis hari ini (WIB) ke setiap karyawan yang berulang tahun, dari setiap pengirim aktif yang
 * jam kirimnya sudah tiba. Aman dipanggil berulang: tiap pasangan pengirim-penerima hanya diproses sekali per tahun.
 * Kalau cron mati saat jam kirim, atau pengirim baru ditambahkan / jamnya dimajukan ke jam yang sudah lewat,
 * ucapan menyusul di jalan cron berikutnya pada hari yang sama.
 */
export async function kirimUcapanUltahOtomatis(now: Date = new Date()): Promise<HasilUcapanOtomatis> {
  const tanggal = toYmd(now);
  const tahun = Number(tanggal.slice(0, 4));
  const { hour, minute, second } = wibParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const jamSekarang = `${pad(hour)}:${pad(minute)}:${pad(second)}`;
  const hasil: HasilUcapanOtomatis = {
    tanggal,
    jam: jamSekarang.slice(0, 5),
    pengirim: 0,
    penerima: 0,
    terkirim: 0,
    dilewati: 0,
    gagal: 0,
  };

  await ensureUcapanUltahTables();

  const [pengirimRows] = await db.query(
    `SELECT o.karyawan_id, o.komentar FROM ucapan_ultah_otomatis o
     JOIN karyawan k ON k.id = o.karyawan_id
     WHERE o.is_aktif = 1 AND k.${KARYAWAN_AKTIF_SQL} AND o.jam_kirim <= ?`,
    [jamSekarang]
  );
  const pengirim = pengirimRows as { karyawan_id: number; komentar: string }[];
  hasil.pengirim = pengirim.length;
  if (pengirim.length === 0) {
    hasil.keterangan = "Belum ada pengirim aktif yang jam kirimnya tiba.";
    return hasil;
  }

  const penerima = await karyawanUltahPada(tanggal);
  hasil.penerima = penerima.length;
  if (penerima.length === 0) return hasil;

  // Baris "proses" yang tertinggal (proses sebelumnya mati di tengah jalan) dibuka lagi supaya dicoba ulang.
  await db.query(
    `DELETE FROM ucapan_ultah_otomatis_log
     WHERE status = 'proses' AND tanggal = ? AND created_at < NOW() - INTERVAL 10 MINUTE`,
    [tanggal]
  );

  for (const p of penerima) {
    for (const s of pengirim) {
      if (s.karyawan_id === p.id) continue; // tidak mengucapkan ke diri sendiri

      // Klaim pasangan ini dulu: kalau sudah ada barisnya (sudah diproses / sedang diproses cron lain), lewati.
      const [klaim] = await db.query<ResultSetHeader>(
        `INSERT IGNORE INTO ucapan_ultah_otomatis_log (pengirim_id, penerima_id, tahun, tanggal, status, komentar)
         VALUES (?, ?, ?, ?, 'proses', ?)`,
        [s.karyawan_id, p.id, tahun, tanggal, s.komentar]
      );
      if (klaim.affectedRows === 0) continue;
      const logId = klaim.insertId;

      try {
        const [manual] = await db.query(
          "SELECT id FROM ucapan_ultah WHERE pengirim_id = ? AND penerima_id = ? AND tahun = ? LIMIT 1",
          [s.karyawan_id, p.id, tahun]
        );
        if ((manual as unknown[]).length > 0) {
          await db.query(
            `UPDATE ucapan_ultah_otomatis_log SET status = 'dilewati', keterangan = 'Sudah mengucapkan sendiri', updated_at = NOW()
             WHERE id = ?`,
            [logId]
          );
          hasil.dilewati++;
          continue;
        }

        const [ucapan] = await db.query<ResultSetHeader>(
          "INSERT INTO ucapan_ultah (pengirim_id, penerima_id, tahun, komentar, created_at) VALUES (?, ?, ?, ?, NOW())",
          [s.karyawan_id, p.id, tahun, s.komentar]
        );
        await db.query(
          "UPDATE ucapan_ultah_otomatis_log SET status = 'terkirim', ucapan_id = ?, updated_at = NOW() WHERE id = ?",
          [ucapan.insertId, logId]
        );
        hasil.terkirim++;
      } catch (error) {
        console.error(`[UcapanUltah] Gagal mengirim ucapan ${s.karyawan_id} → ${p.id}:`, error);
        hasil.gagal++;
        // Lepas klaimnya supaya dicoba lagi di jalan cron berikutnya.
        await db.query("DELETE FROM ucapan_ultah_otomatis_log WHERE id = ? AND status = 'proses'", [logId]).catch(() => {});
      }
    }
  }

  return hasil;
}
