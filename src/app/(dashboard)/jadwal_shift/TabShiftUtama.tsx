"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import { HARI, HARI_SINGKAT, URUT_HARI, type PolaShift } from "@/lib/jadwalShift";
import { aturShiftUtamaKaryawan, hapusPolaShift, jadikanPolaDefault, simpanPolaShift } from "@/app/actions/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { ChipShift, Modal, btnDanger, btnGhost, btnPrimary, inputBase, kartu, labelKecil } from "./ui";

export default function TabShiftUtama({ data }: { data: DataJadwalShift }) {
  const router = useRouter();
  const { showAlert } = useAlert();
  const masterById = useMemo(() => new Map(data.master.map((m) => [m.id, m])), [data.master]);
  const [edit, setEdit] = useState<PolaShift | "baru" | null>(null);
  const [org, setOrg] = useState("");
  const [filterPola, setFilterPola] = useState("");
  const [cari, setCari] = useState("");
  const [dipilih, setDipilih] = useState<Set<number>>(new Set());
  const [polaMassal, setPolaMassal] = useState("");
  const [busy, setBusy] = useState(false);

  const daftarOrg = useMemo(() => [...new Set(data.karyawan.map((k) => k.organisasi).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id")), [data.karyawan]);
  const polaDefault = data.pola.find((p) => p.isDefault);
  const tampil = data.karyawan.filter((k) => {
    if (org && k.organisasi !== org) return false;
    if (filterPola === "kosong" && k.polaId !== null) return false;
    if (filterPola && filterPola !== "kosong" && k.polaId !== Number(filterPola)) return false;
    const q = cari.trim().toLowerCase();
    return !q || `${k.nama} ${k.idKaryawan}`.toLowerCase().includes(q);
  });
  const semuaDipilih = tampil.length > 0 && tampil.every((k) => dipilih.has(k.id));

  const jalankan = async (fn: () => Promise<{ error?: string; message?: string }>, setelah?: () => void) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      setelah?.();
      router.refresh();
    }
  };

  const atur = (ids: number[], polaRaw: string) =>
    jalankan(
      () => aturShiftUtamaKaryawan({ karyawanIds: ids, polaId: polaRaw === "" ? null : Number(polaRaw) }),
      () => setDipilih(new Set())
    );

  return (
    <div className="flex flex-col gap-6">
      {/* Pola */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-3xl">
            Shift Utama = pola mingguan yang berlaku otomatis setiap minggu. Pola <b>Default</b> dipakai karyawan yang belum diberi Shift Utama (mis.
            karyawan baru). Perubahan pola berlaku untuk tanggal yang belum diatur khusus; presensi yang sudah tercatat tidak ikut berubah.
          </p>
          <button className={btnPrimary} onClick={() => setEdit("baru")}>
            <span className="material-symbols-outlined text-[18px]">add</span> Tambah Shift Utama
          </button>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {data.pola.map((p) => (
            <div key={p.id} className={`${kartu} p-4 flex flex-col gap-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-extrabold text-slate-900 dark:text-white truncate">
                    {p.nama}
                    {p.isDefault && <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">Default</span>}
                  </p>
                  {p.keterangan && <p className="text-xs text-slate-500 truncate">{p.keterangan}</p>}
                </div>
                <span className="text-xs font-bold text-slate-500 whitespace-nowrap">{p.jumlahKaryawan} karyawan</span>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {URUT_HARI.map((h) => {
                  const m = p.hari[h] ? masterById.get(p.hari[h]!) : undefined;
                  return (
                    <div key={h} className="text-center" title={m ? `${HARI[h]}: ${m.nama}` : HARI[h]}>
                      <div className={`text-[10px] font-bold ${h === 0 ? "text-rose-500" : "text-slate-400"}`}>{HARI_SINGKAT[h]}</div>
                      {m ? <ChipShift shift={m} kecil tanpaJam /> : <span className="text-xs text-slate-300">-</span>}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 mt-auto">
                <button className={btnGhost} onClick={() => setEdit(p)}>
                  <span className="material-symbols-outlined text-[16px]">edit</span> Ubah
                </button>
                {!p.isDefault && (
                  <button className={btnGhost} disabled={busy} onClick={() => jalankan(() => jadikanPolaDefault(p.id))}>
                    Jadikan Default
                  </button>
                )}
                {!p.isDefault && p.jumlahKaryawan === 0 && (
                  <button
                    className={btnDanger}
                    disabled={busy}
                    onClick={() => confirm(`Hapus Shift Utama "${p.nama}"?`) && jalankan(() => hapusPolaShift(p.id))}
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Penugasan karyawan */}
      <div className={`${kartu} overflow-hidden`}>
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <h2 className="font-extrabold text-slate-900 dark:text-white">Shift Utama per karyawan</h2>
          <div className="flex flex-wrap gap-2">
            <select value={org} onChange={(e) => setOrg(e.target.value)} className={`${inputBase} w-auto`}>
              <option value="">Semua Organisasi</option>
              {daftarOrg.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <select value={filterPola} onChange={(e) => setFilterPola(e.target.value)} className={`${inputBase} w-auto`}>
              <option value="">Semua Shift Utama</option>
              <option value="kosong">Belum diatur</option>
              {data.pola.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama}
                </option>
              ))}
            </select>
            <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama / ID..." className={`${inputBase} w-48`} />
          </div>
        </div>

        {dipilih.size > 0 && (
          <div className="px-4 py-3 bg-brand-50/60 dark:bg-brand-500/5 border-b border-slate-100 dark:border-slate-700 flex flex-wrap items-center gap-2 text-sm">
            <b>{dipilih.size} karyawan dipilih</b>
            <select value={polaMassal} onChange={(e) => setPolaMassal(e.target.value)} className={`${inputBase} w-auto`}>
              <option value="">Belum diatur (pakai default)</option>
              {data.pola.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama}
                </option>
              ))}
            </select>
            <button className={btnPrimary} disabled={busy} onClick={() => atur([...dipilih], polaMassal)}>
              Terapkan ke {dipilih.size} karyawan
            </button>
            <button className={btnGhost} onClick={() => setDipilih(new Set())}>
              Batal pilih
            </button>
          </div>
        )}

        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-2 w-10">
                  <input
                    type="checkbox"
                    checked={semuaDipilih}
                    onChange={() =>
                      setDipilih((lama) => {
                        const baru = new Set(lama);
                        for (const k of tampil) {
                          if (semuaDipilih) baru.delete(k.id);
                          else baru.add(k.id);
                        }
                        return baru;
                      })
                    }
                  />
                </th>
                <th className="text-left px-4 py-2">Karyawan</th>
                <th className="text-left px-4 py-2">Organisasi</th>
                <th className="text-left px-4 py-2">Jenis Jadwal</th>
                <th className="text-left px-4 py-2">Shift Utama</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {tampil.map((k) => (
                <tr key={k.id}>
                  <td className="px-4 py-2">
                    <input
                      type="checkbox"
                      checked={dipilih.has(k.id)}
                      onChange={() =>
                        setDipilih((lama) => {
                          const baru = new Set(lama);
                          if (baru.has(k.id)) baru.delete(k.id);
                          else baru.add(k.id);
                          return baru;
                        })
                      }
                    />
                  </td>
                  <td className="px-4 py-2">
                    <p className="font-bold">{k.nama}</p>
                    <p className="text-xs text-slate-400">{k.idKaryawan || "-"}</p>
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{k.organisasi || "-"}</td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{k.jenisJadwal}</td>
                  <td className="px-4 py-2">
                    <select value={k.polaId ?? ""} disabled={busy} onChange={(e) => atur([k.id], e.target.value)} className={`${inputBase} h-9 w-auto min-w-[200px]`}>
                      <option value="">Belum diatur ({polaDefault ? `default: ${polaDefault.nama}` : "jam default"})</option>
                      {data.pola.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nama}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {edit && (
        <ModalPola
          pola={edit === "baru" ? null : edit}
          data={data}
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

function ModalPola({ pola, data, onClose, onSaved }: { pola: PolaShift | null; data: DataJadwalShift; onClose: () => void; onSaved: () => void }) {
  const { showAlert } = useAlert();
  const pilihan = data.master.filter((m) => m.aktif || Object.values(pola?.hari ?? {}).includes(m.id));
  const [nama, setNama] = useState(pola?.nama ?? "");
  const [keterangan, setKeterangan] = useState(pola?.keterangan ?? "");
  const [hari, setHari] = useState<Record<number, string>>(() =>
    Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((h) => [h, pola?.hari[h] ? String(pola.hari[h]) : ""]))
  );
  const [busy, setBusy] = useState(false);

  const isiSemua = (shiftId: string) => setHari(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((h) => [h, shiftId])));

  const simpan = async () => {
    setBusy(true);
    const res = await simpanPolaShift({
      id: pola?.id ?? null,
      nama,
      keterangan,
      hari: Object.fromEntries(Object.entries(hari).map(([h, v]) => [h, Number(v)])),
    });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      onSaved();
    }
  };

  return (
    <Modal judul={pola ? `Ubah Shift Utama` : "Tambah Shift Utama"} subjudul={pola ? `${pola.jumlahKaryawan} karyawan memakai pola ini` : undefined} onClose={onClose} lebar="max-w-xl">
      <div className="p-6 space-y-4">
        <div>
          <label className={labelKecil}>Nama</label>
          <input value={nama} onChange={(e) => setNama(e.target.value)} maxLength={80} placeholder="Livestream Pagi" className={inputBase} />
        </div>
        <div>
          <label className={labelKecil}>Keterangan</label>
          <input value={keterangan} onChange={(e) => setKeterangan(e.target.value)} maxLength={255} className={inputBase} />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className={`${labelKecil} mb-0`}>Shift per hari</label>
            <select defaultValue="" onChange={(e) => e.target.value && isiSemua(e.target.value)} className={`${inputBase} h-8 w-auto text-xs`}>
              <option value="">Isi semua hari dengan...</option>
              {pilihan.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.kode} · {m.nama}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            {URUT_HARI.map((h) => (
              <div key={h} className="grid grid-cols-[80px_1fr] items-center gap-3">
                <span className={`text-sm font-bold ${h === 0 ? "text-rose-500" : ""}`}>{HARI[h]}</span>
                <select value={hari[h]} onChange={(e) => setHari((lama) => ({ ...lama, [h]: e.target.value }))} className={inputBase}>
                  <option value="">Pilih shift...</option>
                  {pilihan.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.kode} · {m.nama}
                      {m.libur ? "" : ` (${(m.masuk ?? "").slice(0, 5)}${m.pulang ? `–${m.pulang.slice(0, 5)}` : ""})`}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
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
