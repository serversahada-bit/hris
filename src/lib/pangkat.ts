// Pangkat = tingkatan karyawan. Daftarnya dikunci (tidak bisa diubah di Master Data) karena dipakai
// untuk hak approve di Great dan sasaran Peraturan/Pengumuman. Aturan yang sama ada di absen-main/src/lib/roles.ts.

export const PANGKAT_LIST = ["Staff", "Koordinator", "SPV", "Manager"] as const;
export type Pangkat = (typeof PANGKAT_LIST)[number];

/** Pangkat yang boleh approve izin/lembur anggota timnya di Great. */
export const PANGKAT_APPROVER: Pangkat[] = ["SPV", "Manager"];

/** Pangkat yang ditampilkan sebagai pilihan atasan di Struktur & Approval. */
export const PANGKAT_ATASAN: Pangkat[] = ["Koordinator", "SPV", "Manager"];

/** Nilai baku pangkat, atau null kalau kosong / tidak ada di daftar (mis. data lama "Leader"). */
export function normalisasiPangkat(raw: string | null | undefined): Pangkat | null {
  const value = String(raw ?? "").trim().toLowerCase();
  return PANGKAT_LIST.find((p) => p.toLowerCase() === value) ?? null;
}
