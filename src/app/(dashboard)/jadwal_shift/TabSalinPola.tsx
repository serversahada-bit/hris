"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import { labelTanggal, seninDari, tambahHari } from "@/lib/jadwalShift";
import { salinPolaMingguan, type HasilSalinPola, type InputSalinPola } from "@/app/actions/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { btnGhost, btnPrimary, inputBase, kartu, labelKecil } from "./ui";

export default function TabSalinPola({ data }: { data: DataJadwalShift }) {
  const router = useRouter();
  const { showAlert } = useAlert();
  const seninIni = seninDari(data.hariIni);
  const [sumber, setSumber] = useState(tambahHari(seninIni, -7));
  const [mulai, setMulai] = useState(seninIni);
  const [sampai, setSampai] = useState(tambahHari(seninIni, 6));
  const [mode, setMode] = useState<"lewati" | "timpa">("lewati");
  const [org, setOrg] = useState("");
  const [dipilih, setDipilih] = useState<Set<number>>(() => new Set(data.karyawan.map((k) => k.id)));
  const [hasil, setHasil] = useState<HasilSalinPola | null>(null);
  const [busy, setBusy] = useState(false);

  const daftarOrg = useMemo(() => [...new Set(data.karyawan.map((k) => k.organisasi).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id")), [data.karyawan]);
  const tampil = data.karyawan.filter((k) => !org || k.organisasi === org);
  const semuaTampilDipilih = tampil.length > 0 && tampil.every((k) => dipilih.has(k.id));
  const senin = sumber ? seninDari(sumber) : "";

  const input = (simpan: boolean): InputSalinPola => ({ sumber, mulai, sampai, mode, karyawanIds: [...dipilih], simpan });

  const ubah = () => setHasil(null);

  const pratinjau = async () => {
    setBusy(true);
    const res = await salinPolaMingguan(input(false));
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else setHasil(res);
  };

  const simpan = async () => {
    if (!hasil?.diubah) return;
    if (!confirm(`Simpan ${hasil.diubah} perubahan jadwal?`)) return;
    setBusy(true);
    const res = await salinPolaMingguan(input(true));
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Pola disalin.", "success");
      setHasil(null);
      router.refresh();
    }
  };

  const toggleSemua = () => {
    setDipilih((lama) => {
      const baru = new Set(lama);
      for (const k of tampil) {
        if (semuaTampilDipilih) baru.delete(k.id);
        else baru.add(k.id);
      }
      return baru;
    });
    ubah();
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-4 items-start">
      <div className={`${kartu} p-5 space-y-5`}>
        <div>
          <h2 className="font-extrabold text-slate-900 dark:text-white">Salin pola minggu</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Jadwal Senin–Minggu dari minggu sumber disalin ke tanggal tujuan dengan hari yang sama (Senin ke Senin, dst.). Yang disalin adalah jadwal yang
            berlaku, termasuk jadwal khusus di minggu itu.
          </p>
        </div>

        <div>
          <label className={labelKecil}>Minggu sumber (pilih tanggal mana saja di minggu itu)</label>
          <input type="date" value={sumber} onChange={(e) => { setSumber(e.target.value); ubah(); }} className={inputBase} />
          {senin && (
            <p className="text-xs text-slate-500 mt-1">
              {labelTanggal(senin)} s.d. {labelTanggal(tambahHari(senin, 6))}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelKecil}>Tujuan dari</label>
            <input type="date" value={mulai} onChange={(e) => { setMulai(e.target.value); ubah(); }} className={inputBase} />
          </div>
          <div>
            <label className={labelKecil}>Sampai</label>
            <input type="date" value={sampai} onChange={(e) => { setSampai(e.target.value); ubah(); }} className={inputBase} />
          </div>
        </div>

        <div>
          <label className={labelKecil}>Kalau tanggal tujuan sudah punya jadwal khusus</label>
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === "lewati"} onChange={() => { setMode("lewati"); ubah(); }} /> Lewati (jadwal khusus yang sudah ada tetap)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === "timpa"} onChange={() => { setMode("timpa"); ubah(); }} /> Timpa dengan pola sumber
            </label>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className={`${labelKecil} mb-0`}>
              Karyawan ({dipilih.size} dipilih)
            </label>
            <select value={org} onChange={(e) => setOrg(e.target.value)} className={`${inputBase} h-8 w-auto text-xs`}>
              <option value="">Semua Organisasi</option>
              {daftarOrg.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-2xl border border-slate-100 dark:border-slate-700 max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
            <label className="flex items-center gap-2 px-3 py-2 text-xs font-extrabold bg-slate-50 dark:bg-slate-900/40 sticky top-0">
              <input type="checkbox" checked={semuaTampilDipilih} onChange={toggleSemua} /> Pilih semua yang tampil ({tampil.length})
            </label>
            {tampil.map((k) => (
              <label key={k.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={dipilih.has(k.id)}
                  onChange={() => {
                    setDipilih((lama) => {
                      const baru = new Set(lama);
                      if (baru.has(k.id)) baru.delete(k.id);
                      else baru.add(k.id);
                      return baru;
                    });
                    ubah();
                  }}
                />
                <span className="truncate">{k.nama}</span>
                <span className="text-[11px] text-slate-400 truncate">{k.organisasi}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button className={btnPrimary} onClick={pratinjau} disabled={busy || dipilih.size === 0}>
            <span className="material-symbols-outlined text-[18px]">preview</span>
            {busy && !hasil ? "Menghitung..." : "Lihat Pratinjau"}
          </button>
        </div>
      </div>

      <div className={`${kartu} p-5 space-y-4`}>
        <h2 className="font-extrabold text-slate-900 dark:text-white">Pratinjau</h2>
        {!hasil ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Atur pilihan di samping, lalu klik Lihat Pratinjau. Belum ada yang disimpan sampai Anda klik Simpan.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{hasil.diubah} akan diubah</span>
              <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300">{hasil.sama} sudah sama</span>
              <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300">{hasil.dilewati} dilewati (sudah ada jadwal khusus)</span>
              {Boolean(hasil.dihitungUlang) && (
                <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  {hasil.dihitungUlang} presensi akan dihitung ulang
                </span>
              )}
            </div>
            {hasil.contoh && hasil.contoh.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-700 max-h-[55vh]">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2">Karyawan</th>
                      <th className="text-left px-3 py-2">Tanggal</th>
                      <th className="text-left px-3 py-2">Sebelum → Sesudah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {hasil.contoh.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-bold">{r.nama}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap">
                          {labelTanggal(r.tanggal)}
                          {r.adaAbsen && <span className="ml-1 text-[10px] font-bold text-amber-600">sudah absen</span>}
                        </td>
                        <td className="px-3 py-1.5 text-xs">
                          <span className="text-slate-400">{r.sebelum}</span> → <b>{r.sesudah}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(hasil.diubah ?? 0) > (hasil.contoh?.length ?? 0) && (
              <p className="text-xs text-slate-400">Menampilkan {hasil.contoh?.length} dari {hasil.diubah} perubahan.</p>
            )}
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setHasil(null)} disabled={busy}>
                Batal
              </button>
              <button className={btnPrimary} onClick={simpan} disabled={busy || !hasil.diubah}>
                {busy ? "Menyimpan..." : `Simpan ${hasil.diubah} perubahan`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
