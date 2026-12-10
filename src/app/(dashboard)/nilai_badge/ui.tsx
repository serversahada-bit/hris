"use client";

import { kelasWarna } from "@/lib/badgeKpi";
import { simpanNilaiBadge, type HasilSimpanNilaiAksi, type InputSimpanNilai } from "@/app/actions/nilaiBadge";

export const inputBase =
  "w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
export const btnPrimary =
  "h-10 px-4 rounded-xl bg-brand-600 text-white text-xs font-extrabold hover:bg-brand-700 transition disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5";
export const btnGhost =
  "h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5";

export function ChipBadge({ nama, warna, kecil = false }: { nama: string; warna?: string | null; kecil?: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full font-extrabold text-white bg-gradient-to-br ${kelasWarna(warna, nama)} ${
        kecil ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      }`}
    >
      {nama}
    </span>
  );
}

export function Modal({
  judul,
  subjudul,
  onClose,
  children,
  lebar = "max-w-lg",
}: {
  judul: string;
  subjudul?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  lebar?: string;
}) {
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative w-full ${lebar} max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-2xl overflow-hidden`}
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700 flex justify-between items-start gap-4">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">{judul}</h3>
            {subjudul && <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subjudul}</div>}
          </div>
          <button
            onClick={onClose}
            className="h-9 w-9 shrink-0 rounded-xl border border-slate-100 dark:border-slate-600 text-slate-500 hover:text-rose-600 flex items-center justify-center transition"
            aria-label="Tutup"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/**
 * Simpan nilai; kalau badge lama dari Excel akan berganti, tanya dulu lalu simpan ulang dengan konfirmasi.
 * Mengembalikan null kalau user membatalkan.
 */
export async function simpanDenganKonfirmasi(input: InputSimpanNilai): Promise<HasilSimpanNilaiAksi | null> {
  const res = await simpanNilaiBadge(input);
  if (!res.perluKonfirmasi?.length) return res;
  const daftar = res.perluKonfirmasi
    .slice(0, 15)
    .map((g) => `• ${g.nama}: ${g.dari} → ${g.ke}`)
    .join("\n");
  const lebih = res.perluKonfirmasi.length > 15 ? `\n• dan ${res.perluKonfirmasi.length - 15} karyawan lain` : "";
  const ok = confirm(
    `Badge lama (dari Excel) berikut akan berubah mengikuti hasil hitungan nilai:\n\n${daftar}${lebih}\n\nLanjutkan simpan?`
  );
  if (!ok) return null;
  return simpanNilaiBadge({ ...input, konfirmasi: true });
}
