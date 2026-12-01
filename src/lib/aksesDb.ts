import db from "./db";
import "server-only";

// Kolom tambahan admins untuk fitur Kelola User. Semua punya default, jadi baris lama tetap valid.
const ADMIN_COLUMNS: [string, string][] = [
  // 0 = dinonaktifkan: tidak bisa login, sesi yang berjalan langsung gugur.
  ["is_aktif", "TINYINT(1) NOT NULL DEFAULT 1"],
  // Khusus role Admin: 1 = semua menu (termasuk menu baru nanti), 0 = hanya yang dicentang di admin_menu_akses.
  ["akses_penuh", "TINYINT(1) NOT NULL DEFAULT 1"],
  // Naik saat password di-reset / akun dinonaktifkan supaya cookie sesi lama tidak berlaku lagi.
  ["sesi_versi", "INT NOT NULL DEFAULT 0"],
  ["created_by", "INT NULL"],
  ["updated_at", "DATETIME NULL"],
];

let ensured: Promise<void> | null = null;

/** Sekali per proses: dipanggil setiap cek sesi. */
export function ensureAksesTables() {
  ensured ??= migrate().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

async function migrate() {
  // Cek lewat information_schema (bukan ADD COLUMN IF NOT EXISTS) supaya jalan di MariaDB lokal & MySQL 8 production.
  const [rows] = await db.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admins'`
  );
  const existing = new Set((rows as { name: string }[]).map((row) => row.name));
  const missing = ADMIN_COLUMNS.filter(([name]) => !existing.has(name));
  if (missing.length > 0) {
    await db.query(`ALTER TABLE admins ${missing.map(([name, def]) => `ADD COLUMN ${name} ${def}`).join(", ")}`);
  }

  // Menu yang dicentang untuk Staff, dan untuk Admin yang akses_penuh = 0.
  await db.query(`
    CREATE TABLE IF NOT EXISTS admin_menu_akses (
      admin_id INT NOT NULL,
      menu_key VARCHAR(50) NOT NULL,
      PRIMARY KEY (admin_id, menu_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}
