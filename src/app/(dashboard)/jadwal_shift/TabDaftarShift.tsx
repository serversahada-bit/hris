"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import { DAFTAR_WARNA, WARNA_SHIFT, jamPendek, type ShiftMaster } from "@/lib/jadwalShift";
import { simpanShift, ubahAktifShift } from "@/app/actions/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { ChipShift, Modal, btnGhost, btnPrimary, inputBase, kartu, labelKecil } from "./ui";

export default function TabDaftarShift({ data }: { data: DataJadwalShift }) {
  const router = useRouter();
  const { showAlert } = useAlert();
  const [edit, setEdit] = useState<ShiftMaster | "baru" | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const dipakaiDi = (id: number) => data.pola.filter((p) => Object.values(p.hari).includes(id)).map((p) => p.nama);

  const ubahAktif = async (m: ShiftMaster) => {
    setBusy(m.id);
    const res = await ubahAktifShift(m.id, !m.aktif);
    setBusy(null);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      router.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-3xl">
          Daftar shift yang bisa dipilih di Kalender, Shift Utama, dan Import. Mengubah jam shift berlaku untuk tanggal yang mengikuti Shift Utama;
          jadwal yang sudah diatur khusus per tanggal dan presensi yang sudah tercatat tidak ikut berubah.
        </p>
        <button className={btnPrimary} onClick={() => setEdit("baru")}>
          <span className="material-symbols-outlined text-[18px]">add</span> Tambah Shift
        </button>
      </div>

      <div className={`${kartu} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Shift</th>
              <th className="text-left px-4 py-3">Jam</th>
              <th className="text-left px-4 py-3">Dipakai di Shift Utama</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {data.master.map((m) => {
              const pakai = dipakaiDi(m.id);
              return (
                <tr key={m.id} className={m.aktif ? "" : "opacity-60"}>
                  <td className="px-4 py-3">
                    <ChipShift shift={m} tanpaJam />
                  </td>
                  <td className="px-4 py-3 tabular-nums font-bold">
                    {m.libur ? <span className="text-slate-400">Libur</span> : `${jamPendek(m.masuk)}${m.pulang ? ` – ${jamPendek(m.pulang)}` : " (tanpa jam pulang)"}`}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{pakai.length ? pakai.join(", ") : "-"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        m.aktif ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700"
                      }`}
                    >
                      {m.aktif ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button className={btnGhost} onClick={() => setEdit(m)}>
                        <span className="material-symbols-outlined text-[16px]">edit</span> Ubah
                      </button>
                      {!m.libur && (
                        <button className={btnGhost} onClick={() => ubahAktif(m)} disabled={busy === m.id}>
                          {m.aktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {edit && (
        <ModalShift
          shift={edit === "baru" ? null : edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function ModalShift({ shift, onClose, onSaved }: { shift: ShiftMaster | null; onClose: () => void; onSaved: () => void }) {
  const { showAlert } = useAlert();
  const [kode, setKode] = useState(shift?.kode ?? "");
  const [nama, setNama] = useState(shift?.nama ?? "");
  const [masuk, setMasuk] = useState(jamPendek(shift?.masuk) || "08:00");
  const [pulang, setPulang] = useState(shift ? jamPendek(shift.pulang) : "16:00");
  const [warna, setWarna] = useState<string>(shift?.warna ?? "ungu");
  const [urutan, setUrutan] = useState(String(shift?.urutan ?? 50));
  const [busy, setBusy] = useState(false);

  const simpan = async () => {
    setBusy(true);
    const res = await simpanShift({ id: shift?.id ?? null, kode, nama, masuk, pulang, warna, urutan: Number(urutan) });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      onSaved();
    }
  };

  return (
    <Modal judul={shift ? `Ubah Shift ${shift.kode}` : "Tambah Shift"} onClose={onClose}>
      <div className="p-6 space-y-4">
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <div>
            <label className={labelKecil}>Kode</label>
            <input value={kode} onChange={(e) => setKode(e.target.value.toUpperCase())} maxLength={6} placeholder="P" className={`${inputBase} font-bold`} />
          </div>
          <div>
            <label className={labelKecil}>Nama</label>
            <input value={nama} onChange={(e) => setNama(e.target.value)} maxLength={60} placeholder="Shift Pagi" className={inputBase} />
          </div>
        </div>
        {!shift?.libur && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelKecil}>Jam masuk</label>
              <input type="time" value={masuk} onChange={(e) => setMasuk(e.target.value)} className={inputBase} />
            </div>
            <div>
              <label className={labelKecil}>Jam pulang</label>
              <input type="time" value={pulang} onChange={(e) => setPulang(e.target.value)} className={inputBase} />
            </div>
          </div>
        )}
        <div>
          <label className={labelKecil}>Warna</label>
          <div className="flex flex-wrap gap-2">
            {DAFTAR_WARNA.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWarna(w)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${WARNA_SHIFT[w].sel} ${warna === w ? "ring-2 ring-brand-600" : ""}`}
              >
                {WARNA_SHIFT[w].label}
              </button>
            ))}
          </div>
        </div>
        <div className="w-32">
          <label className={labelKecil}>Urutan tampil</label>
          <input type="number" value={urutan} onChange={(e) => setUrutan(e.target.value)} className={inputBase} />
        </div>
        {shift?.libur && <p className="text-xs text-slate-500">Shift Libur tidak punya jam. Karyawan yang tetap absen di hari Libur dicatat hadir biasa.</p>}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button className={btnPrimary} onClick={simpan} disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
