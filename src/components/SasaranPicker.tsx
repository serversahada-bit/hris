"use client";

import { useMemo, useState } from "react";
import {
  JENIS_SASARAN,
  LABEL_SASARAN,
  isSemua,
  karyawanCocok,
  nilaiKaryawan,
  type JenisSasaran,
  type PilihanSasaran,
  type Sasaran,
} from "@/lib/sasaranShared";
import { normalisasiPangkat } from "@/lib/pangkat";

const norm = (v: string | null | undefined) => String(v ?? "").trim().toLowerCase();

type Terlewat = { nama: string; alasan: string };

/**
 * Pilih sasaran penerima (Organisasi, Pangkat, Posisi). Menulis hidden input sasaran_<jenis> untuk form,
 * dan menghitung penerima langsung dari daftar karyawan aktif.
 */
export default function SasaranPicker({
  pilihan,
  value,
  onChange,
}: {
  pilihan: PilihanSasaran;
  value: Sasaran;
  onChange: (value: Sasaran) => void;
}) {
  const [cari, setCari] = useState<Record<JenisSasaran, string>>({ organisasi: "", pangkat: "", posisi: "" });
  const [lihat, setLihat] = useState<"penerima" | "terlewat" | null>(null);

  const { penerima, terlewat } = useMemo(() => {
    const penerima: string[] = [];
    const terlewat: Terlewat[] = [];
    for (const k of pilihan.karyawan) {
      if (karyawanCocok(value, k)) {
        penerima.push(k.nama);
        continue;
      }
      // Terlewat = tidak cocok HANYA karena datanya kosong / belum ada di daftar Master Data.
      // Karyawan yang memang beda (mis. organisasi lain) tidak dihitung.
      let bedaSungguhan = false;
      const alasan: string[] = [];
      for (const jenis of JENIS_SASARAN) {
        if (value[jenis].length === 0) continue;
        const nilai = String(nilaiKaryawan(k, jenis) ?? "").trim();
        if (value[jenis].some((v) => norm(v) === norm(nilai))) continue;
        // Manager memang tidak punya Posisi: bukan data kosong, jadi tidak dihitung "terlewat".
        if (jenis === "posisi" && normalisasiPangkat(k.pangkat) === "Manager") bedaSungguhan = true;
        else if (!nilai) alasan.push(`${LABEL_SASARAN[jenis]} kosong`);
        else if (!pilihan[jenis].some((d) => norm(d) === norm(nilai))) alasan.push(`${LABEL_SASARAN[jenis]} "${nilai}" belum ada di daftar`);
        else bedaSungguhan = true;
      }
      if (!bedaSungguhan && alasan.length > 0) terlewat.push({ nama: k.nama, alasan: alasan.join(", ") });
    }
    return { penerima, terlewat };
  }, [pilihan, value]);

  const toggle = (jenis: JenisSasaran, nilai: string) => {
    const ada = value[jenis].some((v) => norm(v) === norm(nilai));
    onChange({
      ...value,
      [jenis]: ada ? value[jenis].filter((v) => norm(v) !== norm(nilai)) : [...value[jenis], nilai],
    });
  };

  const semua = isSemua(value);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-4">
      {JENIS_SASARAN.flatMap((jenis) => value[jenis].map((nilai) => (
        <input key={`${jenis}-${nilai}`} type="hidden" name={`sasaran_${jenis}`} value={nilai} />
      )))}

      <div>
        <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400">Dibagikan ke</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Kelompok yang tidak dicentang = Semua. Kalau beberapa kelompok dicentang, karyawan harus cocok di semuanya.
        </div>
      </div>

      {JENIS_SASARAN.map((jenis) => {
        const dipilih = value[jenis];
        // Nilai tersimpan yang sudah tidak ada di daftar (item Master Data dihapus) tetap ditampilkan.
        const hilang = dipilih.filter((v) => !pilihan[jenis].some((d) => norm(d) === norm(v)));
        const opsi = [...pilihan[jenis], ...hilang];
        const q = norm(cari[jenis]);
        const tampil = q ? opsi.filter((o) => norm(o).includes(q)) : opsi;
        return (
          <div key={jenis}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">{LABEL_SASARAN[jenis]}</div>
              {opsi.length > 8 && (
                <input
                  value={cari[jenis]}
                  onChange={(e) => setCari({ ...cari, [jenis]: e.target.value })}
                  placeholder={`Cari ${LABEL_SASARAN[jenis].toLowerCase()}...`}
                  className="h-8 w-40 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-brand-300"
                />
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              <button
                type="button"
                onClick={() => onChange({ ...value, [jenis]: [] })}
                className={`h-8 px-3 rounded-xl text-xs font-extrabold border transition ${
                  dipilih.length === 0
                    ? "bg-brand-600 border-brand-600 text-white"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Semua
              </button>
              {tampil.map((o) => {
                const aktif = dipilih.some((v) => norm(v) === norm(o));
                const dihapus = hilang.includes(o);
                return (
                  <label
                    key={o}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-bold border cursor-pointer transition ${
                      aktif
                        ? "bg-brand-50 dark:bg-brand-500/10 border-brand-300 dark:border-brand-700 text-brand-800 dark:text-brand-200"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <input type="checkbox" checked={aktif} onChange={() => toggle(jenis, o)} className="w-3.5 h-3.5 accent-brand-600" />
                    {o}
                    {dihapus && <span className="font-semibold text-amber-600 dark:text-amber-400">(sudah dihapus dari daftar)</span>}
                  </label>
                );
              })}
              {tampil.length === 0 && opsi.length > 0 && <span className="text-xs text-slate-400 self-center">Tidak ditemukan.</span>}
              {opsi.length === 0 && (
                <span className="text-xs text-slate-400 self-center">Daftar masih kosong. Isi dulu di menu Master Data.</span>
              )}
            </div>
          </div>
        );
      })}

      <div
        className={`rounded-xl px-3 py-2.5 text-xs ${
          penerima.length === 0
            ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"
            : "bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300"
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="material-symbols-outlined text-base">group</span>
          {penerima.length === 0 ? (
            <span className="font-extrabold">Tidak ada karyawan yang cocok. Ubah centang di atas.</span>
          ) : (
            <>
              <span>
                Akan diterima <b>{semua ? "semua karyawan aktif" : `${penerima.length} karyawan`}</b>
                {semua && ` (${penerima.length})`}
              </span>
              {!semua && (
                <button type="button" onClick={() => setLihat(lihat === "penerima" ? null : "penerima")} className="font-extrabold text-brand-700 dark:text-brand-300 hover:underline">
                  {lihat === "penerima" ? "tutup" : "lihat"}
                </button>
              )}
            </>
          )}
        </div>
        {terlewat.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-amber-700 dark:text-amber-300">
            <span className="material-symbols-outlined text-base">warning</span>
            <span>
              {terlewat.length} karyawan tidak menerima karena datanya kosong atau belum ada di daftar.
            </span>
            <button type="button" onClick={() => setLihat(lihat === "terlewat" ? null : "terlewat")} className="font-extrabold hover:underline">
              {lihat === "terlewat" ? "tutup" : "lihat"}
            </button>
          </div>
        )}
        {lihat && (
          <div className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
            {lihat === "penerima"
              ? penerima.map((nama, i) => (
                  <div key={i} className="px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200">{nama}</div>
                ))
              : terlewat.map((t, i) => (
                  <div key={i} className="px-3 py-1.5">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{t.nama}</span>
                    <span className="text-slate-500 dark:text-slate-400"> — {t.alasan}</span>
                  </div>
                ))}
          </div>
        )}
      </div>
    </div>
  );
}
