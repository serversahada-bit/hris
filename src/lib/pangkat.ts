// Pangkat = tingkatan karyawan. Daftarnya dikunci (tidak bisa diubah di Master Data) karena dipakai
// untuk hak approve di Great, isian data pekerjaan, gelar tampilan, dan sasaran Peraturan/Pengumuman.
// Aturan yang sama ada di absen-main/src/lib/roles.ts — ubah keduanya bersamaan.

export const PANGKAT_LIST = ["Staff", "Koordinator", "SPV", "Manager"] as const;
export type Pangkat = (typeof PANGKAT_LIST)[number];

/** Pangkat yang boleh approve izin/lembur anggota timnya di Great. */
export const PANGKAT_APPROVER: Pangkat[] = ["Koordinator", "SPV", "Manager"];

/** Pangkat yang ditampilkan sebagai pilihan atasan di Struktur & Approval. Staff tidak bisa jadi atasan. */
export const PANGKAT_ATASAN: Pangkat[] = ["Koordinator", "SPV", "Manager"];

/** Nilai baku pangkat, atau null kalau kosong / tidak ada di daftar (mis. data lama "Leader"). */
export function normalisasiPangkat(raw: string | null | undefined): Pangkat | null {
  const value = String(raw ?? "").trim().toLowerCase();
  return PANGKAT_LIST.find((p) => p.toLowerCase() === value) ?? null;
}

/** Urutan tingkat: Staff 1 ... Manager 4; 0 = kosong / di luar daftar. */
export function tingkatPangkat(raw: string | null | undefined): number {
  const p = normalisasiPangkat(raw);
  return p ? PANGKAT_LIST.indexOf(p) + 1 : 0;
}

/**
 * Isian data pekerjaan sesuai pangkat:
 * - Manager: Organisasi saja.
 * - SPV & Koordinator: Organisasi + Posisi.
 * - Staff, atau pangkat kosong / di luar daftar (data lama): Organisasi + Posisi + Jabatan.
 * Isian yang tidak dipakai tidak dihapus dari data (nilai lama tetap tersimpan), hanya disembunyikan.
 */
export function isianPekerjaan(raw: string | null | undefined): { posisi: boolean; jabatan: boolean } {
  const p = normalisasiPangkat(raw);
  if (p === "Manager") return { posisi: false, jabatan: false };
  if (p === "SPV" || p === "Koordinator") return { posisi: true, jabatan: false };
  return { posisi: true, jabatan: true };
}

/** Posisi yang berlaku untuk karyawan (Manager tidak punya Posisi walau nilai lamanya masih tersimpan). */
export function posisiBerlaku(pangkat: string | null | undefined, posisi: string | null | undefined): string | null {
  if (!isianPekerjaan(pangkat).posisi) return null;
  const v = String(posisi ?? "").trim();
  return v || null;
}

type DataGelar = {
  pangkat?: string | null;
  organisasi?: string | null;
  posisi?: string | null;
  jabatan?: string | null;
};

/**
 * Gelar yang ditampilkan: "Manager Marketing", "SPV Customer Service", "Koordinator Advertiser";
 * Staff / pangkat kosong tetap pakai Jabatan. Sama dengan gelarSql di bawah dan absen-main gelarTampilan.
 */
export function gelarTampilan(k: DataGelar): string {
  const p = normalisasiPangkat(k.pangkat);
  const org = String(k.organisasi ?? "").trim();
  const pos = String(k.posisi ?? "").trim();
  const jab = String(k.jabatan ?? "").trim();
  if (p === "Manager") return org ? `Manager ${org}` : "Manager";
  if (p === "SPV" || p === "Koordinator") {
    const unit = pos || org;
    return unit ? `${p} ${unit}` : p;
  }
  return jab;
}

/** Versi SQL dari gelarTampilan untuk tabel karyawan beralias `k`. Hasil '' kalau tidak ada. */
export function gelarSql(k = "k") {
  const pangkat = `LOWER(TRIM(COALESCE(${k}.pangkat, '')))`;
  const org = `TRIM(COALESCE(${k}.organisasi, ''))`;
  const pos = `TRIM(COALESCE(${k}.posisi, ''))`;
  const unit = `COALESCE(NULLIF(${pos}, ''), ${org})`;
  return `(CASE
    WHEN ${pangkat} = 'manager' THEN TRIM(CONCAT('Manager ', ${org}))
    WHEN ${pangkat} = 'spv' THEN TRIM(CONCAT('SPV ', ${unit}))
    WHEN ${pangkat} = 'koordinator' THEN TRIM(CONCAT('Koordinator ', ${unit}))
    ELSE TRIM(COALESCE(${k}.jabatan, ''))
  END)`;
}
