"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import { labelBulan, labelTanggal } from "@/lib/jadwalShift";
import { pratinjauImportJadwal, simpanImportJadwal, type HasilPratinjauImportJadwal } from "@/app/actions/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { ChipShift, btnGhost, btnPrimary, inputBase, kartu, labelKecil } from "./ui";

export default function TabImport({ data }: { data: DataJadwalShift }) {
  const router = useRouter();
  const { showAlert } = useAlert();
  const [bulan, setBulan] = useState(data.bulan);
  const [org, setOrg] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [hasil, setHasil] = useState<HasilPratinjauImportJadwal | null>(null);
  const [busy, setBusy] = useState(false);

  const daftarOrg = useMemo(() => [...new Set(data.karyawan.map((k) => k.organisasi).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id")), [data.karyawan]);
  const salah = hasil?.baris?.filter((b) => b.error) ?? [];
  const berubah = hasil?.baris?.filter((b) => !b.error) ?? [];
  const templateHref = `/api/jadwal_shift/template?bulan=${bulan}${org ? `&organisasi=${encodeURIComponent(org)}` : ""}`;

  const baca = async () => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    const res = await pratinjauImportJadwal(fd);
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else setHasil(res);
  };

  const simpan = async () => {
    if (!hasil?.perubahan?.length) return;
    setBusy(true);
    const res = await simpanImportJadwal({ perubahan: hasil.perubahan });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Import disimpan.", "success");
      setHasil(null);
      setFile(null);
      router.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className={`${kartu} p-5 space-y-4`}>
          <h2 className="font-extrabold text-slate-900 dark:text-white">1. Download template</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Template berisi daftar karyawan aktif (baris) dan tanggal sebulan (kolom), sudah terisi jadwal yang berlaku sekarang. Ubah sel yang perlu
            diganti saja.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelKecil}>Bulan</label>
              <input type="month" value={bulan} onChange={(e) => setBulan(e.target.value)} className={inputBase} />
            </div>
            <div>
              <label className={labelKecil}>Organisasi</label>
              <select value={org} onChange={(e) => setOrg(e.target.value)} className={inputBase}>
                <option value="">Semua</option>
                {daftarOrg.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <a className={btnPrimary} href={templateHref}>
            <span className="material-symbols-outlined text-[18px]">download</span> Download Template {bulan ? labelBulan(bulan) : ""}
          </a>
          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-bold text-slate-600 dark:text-slate-300">Cara mengisi sel tanggal:</p>
            <p>
              • Kode shift, mis. <b>R</b> atau <b>L</b> (Libur).
            </p>
            <p>
              • Jam khusus, mis. <b>10:00-18:00</b>.
            </p>
            <p>
              • Kode + jam khusus, mis. <b>R 10:00-18:15</b>.
            </p>
            <p>• Sel kosong = tidak diubah. Sel yang isinya sama dengan jadwal sekarang juga dilewati.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.master
              .filter((m) => m.aktif)
              .map((m) => (
                <ChipShift key={m.id} shift={m} kecil />
              ))}
          </div>
        </div>

        <div className={`${kartu} p-5 space-y-4`}>
          <h2 className="font-extrabold text-slate-900 dark:text-white">2. Upload &amp; cek pratinjau</h2>
          <input
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setHasil(null);
            }}
            className="block w-full text-sm file:mr-3 file:h-10 file:px-4 file:rounded-xl file:border-0 file:bg-brand-50 file:text-brand-700 file:font-bold"
          />
          <p className="text-xs text-slate-400">Karyawan dicocokkan memakai ID Sistem, atau ID Karyawan kalau ID Sistem kosong. Nama hanya keterangan.</p>
          <div className="flex justify-end">
            <button className={btnPrimary} onClick={baca} disabled={!file || busy}>
              {busy && !hasil ? "Membaca..." : "Baca File"}
            </button>
          </div>
        </div>
      </div>

      {hasil && (
        <div className={`${kartu} p-5 space-y-4`}>
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {hasil.perubahan?.length ?? 0} jadwal akan diubah
            </span>
            <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300">{hasil.sama ?? 0} sama dengan sekarang</span>
            <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{salah.length} salah (dilewati)</span>
            {Boolean(hasil.dihitungUlang) && (
              <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                {hasil.dihitungUlang} presensi akan dihitung ulang
              </span>
            )}
          </div>
          {(salah.length > 0 || berubah.length > 0) && (
            <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-700 max-h-[55vh]">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2">Baris</th>
                    <th className="text-left px-3 py-2">Karyawan</th>
                    <th className="text-left px-3 py-2">Tanggal</th>
                    <th className="text-left px-3 py-2">Isi Sel</th>
                    <th className="text-left px-3 py-2">Hasil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {[...salah, ...berubah].map((b, i) => (
                    <tr key={i} className={b.error ? "bg-rose-50/50 dark:bg-rose-500/5" : ""}>
                      <td className="px-3 py-1.5 text-slate-400">{b.baris || "-"}</td>
                      <td className="px-3 py-1.5 font-bold">{b.nama}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        {b.tanggal ? labelTanggal(b.tanggal) : "-"}
                        {b.adaAbsen && <span className="ml-1 text-[10px] font-bold text-amber-600">sudah absen</span>}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-xs">{b.isi || "-"}</td>
                      <td className="px-3 py-1.5 text-xs">
                        {b.error ? (
                          <span className="text-rose-600">{b.error}</span>
                        ) : (
                          <>
                            <span className="text-slate-400">{b.sebelum}</span> → <b>{b.sesudah}</b>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setHasil(null)} disabled={busy}>
              Batal
            </button>
            <button className={btnPrimary} onClick={simpan} disabled={busy || !hasil.perubahan?.length}>
              {busy ? "Menyimpan..." : `Simpan ${hasil.perubahan?.length ?? 0} perubahan`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
