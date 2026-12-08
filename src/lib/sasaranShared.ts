// Sasaran (penerima) Pengumuman HC & Peraturan Perusahaan per Organisasi, Pangkat, dan Posisi.
// File ini dipakai server & client, jadi tidak boleh mengimpor db.
//
// Aturan (sama dengan absen-main src/lib/sasaran.ts — ubah keduanya bersamaan):
// - Kelompok tanpa centang = Semua.
// - Kelompok yang dicentang: karyawan harus cocok dengan salah satu nilainya (OR di dalam kelompok).
// - Beberapa kelompok dicentang: karyawan harus lolos semuanya (AND antar kelompok).
// - Nilai karyawan kosong / berbeda dengan semua centang = tidak menerima.
// - Manager tidak punya Posisi: kalau kelompok Posisi dicentang, Manager tidak menerima
//   (walau nilai posisi lamanya masih tersimpan). Jangkau Manager lewat Organisasi/Pangkat.
// - Dicocokkan dengan data karyawan terbaru (tidak di-snapshot), tanpa beda huruf besar/kecil & spasi di ujung.

import { posisiBerlaku } from "./pangkat";

export const JENIS_SASARAN = ["organisasi", "pangkat", "posisi"] as const;
export type JenisSasaran = (typeof JENIS_SASARAN)[number];
export type TipeDokumen = "pengumuman" | "peraturan";

export type Sasaran = Record<JenisSasaran, string[]>;

export const LABEL_SASARAN: Record<JenisSasaran, string> = {
  organisasi: "Organisasi",
  pangkat: "Pangkat",
  posisi: "Posisi",
};

export const PANJANG_MAKS_SASARAN = 120;

export function sasaranKosong(): Sasaran {
  return { organisasi: [], pangkat: [], posisi: [] };
}

export function isSemua(sasaran: Sasaran) {
  return JENIS_SASARAN.every((jenis) => sasaran[jenis].length === 0);
}

function norm(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase();
}

export type DataSasaranKaryawan = { organisasi: string | null; pangkat: string | null; posisi: string | null };

/** Data untuk komponen pilih sasaran: pilihan centang + karyawan aktif untuk hitung penerima di browser. */
export type PilihanSasaran = {
  organisasi: string[];
  pangkat: string[];
  posisi: string[];
  karyawan: (DataSasaranKaryawan & { nama: string })[];
};

/** Nilai karyawan per kelompok (Manager: Posisi selalu kosong). */
export function nilaiKaryawan(k: DataSasaranKaryawan, jenis: JenisSasaran) {
  return jenis === "posisi" ? posisiBerlaku(k.pangkat, k.posisi) : k[jenis];
}

/** Versi JS dari sasaranCocokSql — dipakai untuk hitung penerima di form sebelum disimpan. */
export function karyawanCocok(sasaran: Sasaran, k: DataSasaranKaryawan) {
  return JENIS_SASARAN.every((jenis) => {
    const daftar = sasaran[jenis];
    if (daftar.length === 0) return true;
    const nilai = norm(nilaiKaryawan(k, jenis));
    return nilai !== "" && daftar.some((d) => norm(d) === nilai);
  });
}

/** "Marketing · SPV, Manager" atau "Semua karyawan". */
export function labelSasaran(sasaran: Sasaran) {
  if (isSemua(sasaran)) return "Semua karyawan";
  return JENIS_SASARAN.filter((jenis) => sasaran[jenis].length > 0)
    .map((jenis) => sasaran[jenis].join(", "))
    .join(" · ");
}
