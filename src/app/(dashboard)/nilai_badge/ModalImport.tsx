"use client";

import { useState } from "react";
import { useAlert } from "@/components/AlertProvider";
import { KOMPONEN, formatNilai, formatSkor, labelPeriode } from "@/lib/badgeKpi";
import { pratinjauImportNilai, type BarisImport } from "@/app/actions/nilaiBadge";
import { ChipBadge, Modal, btnGhost, btnPrimary, simpanDenganKonfirmasi } from "./ui";

/** Import Excel dua langkah: baca file → pratinjau (baris salah ditandai) → simpan baris yang berubah. */
export default function ModalImport({ periode, onClose, onSaved }: { periode: string; onClose: () => void; onSaved: () => void }) {
  const { showAlert } = useAlert();
  const [file, setFile] = useState<File | null>(null);
  const [baris, setBaris] = useState<BarisImport[] | null>(null);
  const [busy, setBusy] = useState(false);

  const siap = (baris ?? []).filter((b) => !b.error && b.berubah && b.karyawanId);
  const salah = (baris ?? []).filter((b) => b.error);
  const sama = (baris ?? []).filter((b) => !b.error && !b.berubah);

  const baca = async () => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("periode", periode);
    const res = await pratinjauImportNilai(fd);
    setBusy(false);
    if (res.error || !res.baris) {
      showAlert(res.error ?? "File tidak bisa dibaca.", "error");
      return;
    }
    setBaris(res.baris);
  };

  const simpan = async () => {
    if (siap.length === 0) return;
    setBusy(true);
    const res = await simpanDenganKonfirmasi({
      periode,
      perubahan: siap.map((b) => ({ karyawanId: b.karyawanId!, nilai: b.dariFile })),
    });
    setBusy(false);
    if (!res) return;
    if (res.error) {
      showAlert(res.error, "error");
      return;
    }
    showAlert(res.message ?? "Import disimpan.", "success");
    onSaved();
  };

  const nilaiTeks = (b: BarisImport) =>
    KOMPONEN.map((k) => {
      const v = b.hasil[k];
      const dariFile = b.dariFile[k] !== undefined && b.dariFile[k] !== b.lama[k];
      return (
        <span key={k} className={dariFile ? "font-bold text-slate-900 dark:text-white" : "text-slate-400"}>
          {v === null ? "-" : formatNilai(v)}
        </span>
      );
    }).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, " / ", el]), []);

  return (
    <Modal judul="Import Nilai dari Excel" subjudul={`Penilaian ${labelPeriode(periode)}`} onClose={onClose} lebar={baris ? "max-w-4xl" : "max-w-lg"}>
      {!baris ? (
        <div className="p-6 space-y-4">
          <ol className="text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5 space-y-1">
            <li>
              <a className="text-brand-600 font-bold hover:underline" href={`/api/nilai_badge/template?periode=${periode}`}>
                Download template
              </a>{" "}
              (sudah berisi daftar karyawan dan nilai yang ada).
            </li>
            <li>Isi kolom Kinerja, Marketing, Perilaku. Sel kosong = nilai lama tidak diubah. Bobot tiap karyawan mengikuti Organisasi &amp; Pangkatnya.</li>
            <li>Upload file, cek pratinjaunya, lalu simpan.</li>
          </ol>
          <p className="text-xs text-slate-400">Karyawan dicocokkan memakai ID Sistem, atau ID Karyawan kalau ID Sistem kosong. Nama hanya keterangan.</p>
          <input
            type="file"
            accept=".xlsx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:h-10 file:px-4 file:rounded-xl file:border-0 file:bg-brand-50 file:text-brand-700 file:font-bold"
          />
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={onClose}>
              Batal
            </button>
            <button className={btnPrimary} onClick={baca} disabled={!file || busy}>
              {busy ? "Membaca..." : "Baca File"}
            </button>
          </div>
        </div>
      ) : (
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {siap.length} siap disimpan
            </span>
            <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300">{sama.length} tidak berubah</span>
            <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{salah.length} salah (dilewati)</span>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-700">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-3 py-2 font-extrabold">Baris</th>
                  <th className="text-left px-3 py-2 font-extrabold">Karyawan</th>
                  <th className="text-left px-3 py-2 font-extrabold whitespace-nowrap">Kinerja / Marketing / Perilaku</th>
                  <th className="text-right px-3 py-2 font-extrabold">Skor</th>
                  <th className="text-left px-3 py-2 font-extrabold">Hasil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {[...salah, ...siap, ...sama].map((b) => (
                  <tr key={b.baris} className={b.error ? "bg-rose-50/50 dark:bg-rose-500/5" : ""}>
                    <td className="px-3 py-2 text-slate-400">{b.baris}</td>
                    <td className="px-3 py-2">
                      <p className="font-bold">{b.nama}</p>
                      <p className="text-xs text-slate-400">
                        {b.idKaryawan || "-"}
                        {b.bobot ? ` · Bobot ${b.bobot}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">{b.error ? "-" : nilaiTeks(b)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold">{b.error ? "-" : formatSkor(b.skor)}</td>
                    <td className="px-3 py-2">
                      {b.error ? (
                        <span className="text-xs text-rose-600">{b.error}</span>
                      ) : !b.berubah ? (
                        <span className="text-xs text-slate-400">Tidak berubah</span>
                      ) : b.badge ? (
                        <ChipBadge nama={b.badge} warna={b.warna} kecil />
                      ) : (
                        <span className="text-xs text-slate-400">Belum lengkap</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-400">Angka tebal = nilai baru dari file; abu-abu = nilai lama yang dipertahankan.</p>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setBaris(null)} disabled={busy}>
              Pilih file lain
            </button>
            <button className={btnPrimary} onClick={simpan} disabled={busy || siap.length === 0}>
              {busy ? "Menyimpan..." : `Simpan ${siap.length} karyawan`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
