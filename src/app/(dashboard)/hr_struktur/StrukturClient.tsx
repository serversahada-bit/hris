"use client";

import { useMemo, useState, useTransition } from "react";
import { setAtasanLangsung } from "@/app/actions/struktur";
import { useAlert } from "@/components/AlertProvider";
import { gelarTampilan, normalisasiPangkat, tingkatPangkat } from "@/lib/pangkat";

type Karyawan = {
  id: number;
  nama: string;
  email_kerja?: string | null;
  organisasi?: string | null;
  jabatan?: string | null;
  posisi?: string | null;
  pangkat?: string | null;
  manager_id?: number | null;
  manager_nama?: string | null;
};

type Atasan = {
  id: number;
  nama: string;
  organisasi?: string | null;
  jabatan?: string | null;
  posisi?: string | null;
  pangkat?: string | null;
};

const selectClass =
  "flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-[#3c50e0] focus:border-[#3c50e0]";

function labelAtasan(m: Atasan) {
  const gelar = gelarTampilan(m) || normalisasiPangkat(m.pangkat) || m.jabatan || "";
  return gelar ? `${m.nama} (${gelar})` : m.nama;
}

/** Peringatan kalau pangkat atasan tidak lebih tinggi dari karyawan (tetap boleh disimpan). */
function peringatanPangkat(anggota: Karyawan, atasan: Atasan | undefined) {
  if (!atasan) return null;
  const tAtasan = tingkatPangkat(atasan.pangkat);
  const tAnggota = tingkatPangkat(anggota.pangkat);
  if (tAtasan === 0 || tAnggota === 0 || tAtasan > tAnggota) return null;
  return `Pangkat atasan (${normalisasiPangkat(atasan.pangkat)}) tidak lebih tinggi dari karyawan ini (${normalisasiPangkat(anggota.pangkat)}). Tetap boleh disimpan, pastikan memang begitu.`;
}

export default function StrukturClient({
  karyawanList,
  managerOptions,
}: {
  karyawanList: Karyawan[];
  managerOptions: Atasan[];
}) {
  const { showAlert } = useAlert();
  const [isPending, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [hanyaTanpaAtasan, setHanyaTanpaAtasan] = useState(false);

  // Jumlah bawahan langsung & seluruh tim ke bawah (dipakai juga untuk Badge Tim di Great).
  const jumlahTim = useMemo(() => {
    const anak = new Map<number, number[]>();
    for (const k of karyawanList) {
      if (!k.manager_id) continue;
      anak.set(k.manager_id, [...(anak.get(k.manager_id) ?? []), k.id]);
    }
    const hasil = new Map<number, { langsung: number; total: number }>();
    for (const [managerId, langsung] of anak) {
      const dilihat = new Set<number>([managerId]);
      const antrian = [...langsung];
      while (antrian.length > 0) {
        const id = antrian.pop()!;
        if (dilihat.has(id)) continue;
        dilihat.add(id);
        antrian.push(...(anak.get(id) ?? []));
      }
      hasil.set(managerId, { langsung: langsung.length, total: dilihat.size - 1 });
    }
    return hasil;
  }, [karyawanList]);

  const jumlahTanpaAtasan = karyawanList.filter((k) => !k.manager_id).length;

  const term = searchTerm.toLowerCase();
  const filteredList = karyawanList.filter(
    (k) =>
      (!hanyaTanpaAtasan || !k.manager_id) &&
      (k.nama?.toLowerCase().includes(term) ||
        k.organisasi?.toLowerCase().includes(term) ||
        gelarTampilan(k).toLowerCase().includes(term))
  );

  const handleSimpan = (anggotaId: number, form: FormData) => {
    const managerId = Number(form.get("manager_id"));
    setActiveId(anggotaId);

    startTransition(async () => {
      const res = await setAtasanLangsung(anggotaId, managerId);
      if (!res.success) showAlert(res.message, "error");
      else if ("peringatan" in res && res.peringatan) showAlert(res.message, "warning");
      setActiveId(null);
    });
  };

  return (
    <div className="animate-in fade-in duration-500 w-full flex flex-col gap-6 relative">
      {/* Header card */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-100 dark:border-slate-700 px-6 py-5 flex items-start gap-4 transition-colors">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#3c50e0] to-[#5a6cf3] text-white grid place-items-center text-sm font-extrabold shadow-md shrink-0">
          SA
        </div>
        <div className="flex-1">
          <div className="text-base font-extrabold text-slate-800 dark:text-white tracking-tight">Struktur Atasan Langsung</div>
          <div className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
            Atur siapa atasan langsung setiap karyawan. Data ini dipakai untuk approval izin & lembur, dan untuk Badge Tim
            di Great: atasan bisa melihat badge seluruh timnya ke bawah.
          </div>
        </div>
      </div>

      {/* Filter / Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {jumlahTanpaAtasan > 0 ? (
          <button
            type="button"
            onClick={() => setHanyaTanpaAtasan((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-bold border transition-colors ${
              hanyaTanpaAtasan
                ? "bg-amber-500 text-white border-amber-500"
                : "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/30"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">person_alert</span>
            {jumlahTanpaAtasan} karyawan belum punya atasan
            {hanyaTanpaAtasan && <span className="material-symbols-outlined text-[16px]">close</span>}
          </button>
        ) : (
          <span />
        )}
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
          <input
            type="text"
            placeholder="Cari karyawan..."
            className="pl-9 pr-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:border-[#3c50e0] focus:ring-1 focus:ring-[#3c50e0]"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Tabel struktur */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden transition-colors">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/50">
          <div>
            <div className="text-sm font-bold text-slate-800 dark:text-white">Daftar Struktur Tim</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih atasan langsung lalu klik Simpan per baris karyawan. Staff tidak bisa jadi atasan, dan struktur tidak boleh
              berputar.
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/80 dark:bg-slate-900/50">
              <tr>
                <th className="px-5 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 w-12">#</th>
                <th className="px-5 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">Karyawan</th>
                <th className="px-5 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">Organisasi</th>
                <th className="px-5 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">Atasan Langsung</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-slate-400 text-sm">
                    Belum ada data karyawan yang cocok.
                  </td>
                </tr>
              ) : (
                filteredList.map((k, idx) => (
                  <BarisStruktur
                    key={k.id}
                    k={k}
                    nomor={idx + 1}
                    managerOptions={managerOptions}
                    tim={jumlahTim.get(k.id)}
                    menyimpan={isPending && activeId === k.id}
                    onSimpan={(form) => handleSimpan(k.id, form)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function BarisStruktur({
  k,
  nomor,
  managerOptions,
  tim,
  menyimpan,
  onSimpan,
}: {
  k: Karyawan;
  nomor: number;
  managerOptions: Atasan[];
  tim?: { langsung: number; total: number };
  menyimpan: boolean;
  onSimpan: (form: FormData) => void;
}) {
  const [pilihan, setPilihan] = useState(k.manager_id ? String(k.manager_id) : "");

  // Atasan sekarang tetap tampil walau sudah tidak memenuhi syarat pilihan atasan (mis. pangkatnya diturunkan).
  const opsi = useMemo(() => {
    const tanpaDiriSendiri = managerOptions.filter((m) => m.id !== k.id);
    if (!k.manager_id || tanpaDiriSendiri.some((m) => m.id === k.manager_id)) return tanpaDiriSendiri;
    return [{ id: k.manager_id, nama: k.manager_nama || `ID ${k.manager_id}` }, ...tanpaDiriSendiri];
  }, [managerOptions, k.id, k.manager_id, k.manager_nama]);

  const atasanDipilih = opsi.find((m) => String(m.id) === pilihan);
  const peringatan = peringatanPangkat(k, atasanDipilih);
  const gelar = gelarTampilan(k);

  return (
    <tr className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-700/50 transition-colors">
      <td className="px-5 py-4 align-top text-xs text-slate-400 font-medium">{nomor}</td>

      {/* Karyawan */}
      <td className="px-5 py-4 align-top">
        <div className="flex items-center gap-3 mb-1">
          <img
            src={`https://ui-avatars.com/api/?name=${encodeURIComponent(k.nama)}&background=f1f5f9&color=475569`}
            className="w-8 h-8 rounded-full shadow-sm"
            alt="avatar"
          />
          <div>
            <div className="font-bold text-slate-800 dark:text-white text-[14px]">{k.nama}</div>
            {k.email_kerja && <div className="text-[12px] text-slate-500 dark:text-slate-400">{k.email_kerja}</div>}
          </div>
        </div>
        <div className="text-[12px] text-slate-400 font-medium mt-2 flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">ID {k.id}</span>
          {normalisasiPangkat(k.pangkat) && <span>· {normalisasiPangkat(k.pangkat)}</span>}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {k.manager_nama ? (
            <div className="text-[12px] text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-1 rounded inline-flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]">verified_user</span>
              Atasan: <span className="font-bold">{k.manager_nama}</span>
            </div>
          ) : (
            <div className="text-[12px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-1 rounded inline-flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]">person_alert</span>
              Belum punya atasan
            </div>
          )}
          {tim && (
            <div
              className="text-[12px] text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-1 rounded inline-flex items-center gap-1.5"
              title="Bawahan langsung / seluruh tim ke bawah"
            >
              <span className="material-symbols-outlined text-[14px]">groups</span>
              Membawahi <span className="font-bold">{tim.langsung}</span> langsung
              {tim.total > tim.langsung && (
                <>
                  {" "}· <span className="font-bold">{tim.total}</span> total
                </>
              )}
            </div>
          )}
        </div>
      </td>

      {/* Organisasi */}
      <td className="px-5 py-4 align-top">
        <div className="text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1">{k.organisasi || "-"}</div>
        <div className="text-[12px] text-slate-500 dark:text-slate-400 font-medium">{gelar}</div>
      </td>

      {/* Atasan selector */}
      <td className="px-5 py-4 align-top">
        <form action={onSimpan} className="flex items-start gap-2">
          <select name="manager_id" value={pilihan} onChange={(e) => setPilihan(e.target.value)} className={selectClass}>
            <option value="">-- Tidak ada atasan --</option>
            {opsi.map((m) => (
              <option key={m.id} value={m.id}>
                {labelAtasan(m)}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={menyimpan}
            className="h-9 px-4 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-[#3c50e0] hover:text-white dark:hover:bg-[#3c50e0] text-[13px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center min-w-[80px]"
          >
            {menyimpan ? (
              <div className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div>
            ) : (
              "Simpan"
            )}
          </button>
        </form>
        {peringatan && (
          <p className="mt-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-start gap-1">
            <span className="material-symbols-outlined text-[14px] mt-px">warning</span>
            <span>{peringatan}</span>
          </p>
        )}
      </td>
    </tr>
  );
}
