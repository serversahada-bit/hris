"use client";

import { jamPendek, warnaShift, type ShiftMaster } from "@/lib/jadwalShift";

export const inputBase =
  "w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
export const btnPrimary =
  "h-10 px-4 rounded-xl bg-brand-600 text-white text-xs font-extrabold hover:bg-brand-700 transition disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5";
export const btnGhost =
  "h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5";
export const btnDanger =
  "h-10 px-3.5 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-500/20 transition disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5";
export const kartu = "bg-white dark:bg-slate-800 rounded-3xl border border-slate-100 dark:border-slate-700 shadow-sm";
export const labelKecil = "block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5";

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
      <div className={`relative w-full ${lebar} max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-2xl overflow-hidden`}>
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

/** Chip kode + nama + jam shift, berwarna sesuai shift. */
export function ChipShift({ shift, kecil = false, tanpaJam = false }: { shift: ShiftMaster; kecil?: boolean; tanpaJam?: boolean }) {
  const w = warnaShift(shift.warna);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg font-bold ${w.sel} ${kecil ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"} ${shift.aktif ? "" : "opacity-50"}`}>
      <span className="font-extrabold">{shift.kode}</span>
      <span className="font-semibold">{shift.nama}</span>
      {!tanpaJam && !shift.libur && (
        <span className="tabular-nums opacity-80">
          {jamPendek(shift.masuk)}
          {shift.pulang ? `–${jamPendek(shift.pulang)}` : ""}
        </span>
      )}
    </span>
  );
}

export function Kosong({ ikon, judul, teks }: { ikon: string; judul: string; teks?: string }) {
  return (
    <div className="p-10 text-center">
      <span className="material-symbols-outlined text-[48px] text-slate-300 dark:text-slate-600">{ikon}</span>
      <p className="mt-2 font-extrabold text-slate-700 dark:text-slate-200">{judul}</p>
      {teks && <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{teks}</p>}
    </div>
  );
}
