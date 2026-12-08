import "server-only";
import db from "./db";
import { PANGKAT_LIST, isianPekerjaan } from "./pangkat";

// Daftar pilihan dropdown Organisasi & Posisi di data karyawan, dikelola di menu Master Data.
// Data karyawan tetap menyimpan teks (bukan id), jadi menghapus item daftar tidak mengubah data karyawan.

export const JENIS_MASTER = ["organisasi", "posisi"] as const;
export type JenisMaster = (typeof JENIS_MASTER)[number];

export const JENIS_LABEL: Record<JenisMaster, string> = {
  organisasi: "Organisasi",
  posisi: "Posisi",
};

/** Panjang maksimal mengikuti kolom karyawan (organisasi VARCHAR(50), posisi VARCHAR(120)). */
export const PANJANG_MAKS: Record<JenisMaster, number> = {
  organisasi: 50,
  posisi: 120,
};

export function isJenisMaster(value: string): value is JenisMaster {
  return (JENIS_MASTER as readonly string[]).includes(value);
}

export type PilihanKaryawan = {
  organisasi: string[];
  posisi: string[];
  /** Saran ketikan untuk Jabatan (isi bebas): jabatan yang sudah pernah dipakai. */
  jabatan: string[];
};

let ensured: Promise<void> | null = null;

export function ensureMasterDataTables() {
  ensured ??= migrate().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS master_data (
      id INT AUTO_INCREMENT PRIMARY KEY,
      jenis VARCHAR(20) NOT NULL,
      nama VARCHAR(120) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_jenis_nama (jenis, nama)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // Riwayat Karir ikut mencatat Posisi. Cek lewat information_schema supaya jalan di MariaDB & MySQL 8.
  const [tables] = await db.query(
    `SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'riwayat_karir'`
  );
  if ((tables as unknown[]).length > 0) {
    const [cols] = await db.query(
      `SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'riwayat_karir' AND COLUMN_NAME = 'posisi'`
    );
    if ((cols as unknown[]).length === 0) {
      await db.query("ALTER TABLE riwayat_karir ADD COLUMN posisi VARCHAR(120) NULL AFTER jabatan");
    }
  }
}

export async function getDaftarMaster(jenis: JenisMaster): Promise<string[]> {
  await ensureMasterDataTables();
  const [rows] = await db.query("SELECT nama FROM master_data WHERE jenis = ? ORDER BY nama ASC", [jenis]);
  return (rows as { nama: string }[]).map((r) => r.nama);
}

/** Pilihan dropdown untuk form Tambah/Edit Karyawan dan Update Karir. */
export async function getPilihanKaryawan(): Promise<PilihanKaryawan> {
  const { organisasi, posisi } = await getPilihanKaryawanDaftar();
  const [rows] = await db.query(
    `SELECT DISTINCT TRIM(jabatan) AS jabatan FROM karyawan
     WHERE jabatan IS NOT NULL AND TRIM(jabatan) <> ''
     ORDER BY jabatan ASC`
  );
  const jabatan = (rows as { jabatan: string }[]).map((r) => r.jabatan);
  return { organisasi, posisi, jabatan };
}

/** Sama persis dengan salah satu item daftar (tidak peka huruf besar/kecil, seperti collation DB). */
export function adaDiDaftar(daftar: readonly string[], value: string) {
  return cariDiDaftar(daftar, value) !== undefined;
}

function cariDiDaftar(daftar: readonly string[], value: string) {
  const v = value.trim().toLowerCase();
  return daftar.find((d) => d.toLowerCase() === v);
}

export type NilaiPekerjaanValid = { organisasi: string; posisi: string | null; jabatan: string | null; pangkat: string };

/**
 * Cek Pangkat, Organisasi, Posisi, Jabatan dari form. Yang wajib mengikuti pangkat (lihat isianPekerjaan):
 * Manager hanya Organisasi; SPV/Koordinator + Posisi; Staff (atau pangkat lama di luar daftar) + Posisi + Jabatan.
 * Isian yang tidak dipakai pangkatnya dikembalikan null = nilai lama di database dibiarkan (tidak ditimpa).
 * Organisasi/Posisi/Pangkat harus dari daftar, kecuali sama dengan nilai lama karyawan (data lama boleh dipertahankan).
 */
export async function validasiPekerjaan(
  formData: FormData,
  lama?: Partial<Record<keyof NilaiPekerjaanValid, string | null>>
): Promise<{ error: string } | { nilai: NilaiPekerjaanValid }> {
  const ambil = (k: string) => String(formData.get(k) ?? "").trim();
  const sama = (a: string, b: string | null | undefined) => a.toLowerCase() === String(b ?? "").trim().toLowerCase();
  const { organisasi: daftarOrg, posisi: daftarPos } = await getPilihanKaryawanDaftar();

  const pilih = (label: string, value: string, daftar: readonly string[], nilaiLama: string | null | undefined) => {
    if (!value) return { error: `${label} wajib dipilih.` };
    const cocok = cariDiDaftar(daftar, value);
    if (cocok) return { value: cocok };
    if (nilaiLama && sama(value, nilaiLama)) return { value: String(nilaiLama).trim() };
    return { error: `${label} "${value}" belum ada di daftar. Tambahkan dulu di menu Master Data.` };
  };

  const pangkat = pilih("Pangkat", ambil("pangkat"), PANGKAT_LIST, lama?.pangkat);
  if ("error" in pangkat) return { error: pangkat.error! };
  const isian = isianPekerjaan(pangkat.value);

  const org = pilih("Organisasi", ambil("organisasi"), daftarOrg, lama?.organisasi);
  if ("error" in org) return { error: org.error! };

  let posisi: string | null = null;
  if (isian.posisi) {
    const pos = pilih("Posisi", ambil("posisi"), daftarPos, lama?.posisi);
    if ("error" in pos) return { error: pos.error! };
    posisi = pos.value!;
  }

  let jabatan: string | null = null;
  if (isian.jabatan) {
    jabatan = ambil("jabatan").replace(/\s+/g, " ");
    if (!jabatan) return { error: "Jabatan wajib diisi." };
    if (jabatan.length > 50) return { error: "Jabatan maksimal 50 karakter." };
  }

  return { nilai: { organisasi: org.value!, posisi, jabatan, pangkat: pangkat.value! } };
}

async function getPilihanKaryawanDaftar() {
  const [organisasi, posisi] = await Promise.all([getDaftarMaster("organisasi"), getDaftarMaster("posisi")]);
  return { organisasi, posisi };
}
