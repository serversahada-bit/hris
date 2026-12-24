"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import {
  HARI,
  HARI_SINGKAT,
  geserBulan,
  geserJam,
  hariDariYmd,
  jamPendek,
  labelBulan,
  labelTanggal,
  normalJam,
  warnaShift,
  type ShiftMaster,
} from "@/lib/jadwalShift";
import type { SelKalender } from "@/lib/jadwalShiftDb";
import { kembalikanSelKalender, simpanSelKalender, type SelInput } from "@/app/actions/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { ChipShift, Kosong, Modal, btnDanger, btnGhost, btnPrimary, inputBase, kartu, labelKecil } from "./ui";

const kunci = (id: number, t: string) => `${id}|${t}`;
const LABEL_SUMBER_SEL: Record<SelKalender["b"], string> = { t: "Diatur khusus tanggal ini", u: "Shift Utama", d: "Default (belum punya Shift Utama)" };

function teksSel(c: SelKalender | undefined) {
  if (!c) return "-";
  if (c.l) return c.n;
  return `${c.n} ${c.m}${c.p ? `–${c.p}` : ""}`;
}

export default function TabKalender({ data }: { data: DataJadwalShift }) {
  const router = useRouter();
  const [org, setOrg] = useState("");
  const [jenis, setJenis] = useState<"" | "tetap" | "shift">("");
  const [cari, setCari] = useState("");
  const [modePilih, setModePilih] = useState(false);
  const [dipilih, setDipilih] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<{ jenis: "atur" | "kembali"; sel: SelInput[] } | null>(null);

  const masterById = useMemo(() => new Map(data.master.map((m) => [m.id, m])), [data.master]);
  const polaById = useMemo(() => new Map(data.pola.map((p) => [p.id, p])), [data.pola]);
  const daftarOrg = useMemo(() => [...new Set(data.karyawan.map((k) => k.organisasi).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id")), [data.karyawan]);
  const namaKaryawan = useMemo(() => new Map(data.karyawan.map((k) => [k.id, k.nama])), [data.karyawan]);

  const tampil = data.karyawan.filter((k) => {
    if (org && k.organisasi !== org) return false;
    const isTetap = k.jenisJadwal === "Tetap";
    if (jenis === "tetap" && !isTetap) return false;
    if (jenis === "shift" && isTetap) return false;
    const q = cari.trim().toLowerCase();
    return !q || `${k.nama} ${k.idKaryawan} ${k.gelar}`.toLowerCase().includes(q);
  });

  const jumlahKhusus = Object.values(data.sel).filter((c) => c.b === "t").length;
  const pindahBulan = (bulan: string) => router.push(`/jadwal_shift?tab=kalender&bulan=${bulan}`);

  const toggle = (keys: string[]) => {
    setDipilih((lama) => {
      const baru = new Set(lama);
      const semua = keys.every((k) => baru.has(k));
      for (const k of keys) {
        if (semua) baru.delete(k);
        else baru.add(k);
      }
      return baru;
    });
  };

  const klikSel = (id: number, t: string) => {
    if (modePilih) toggle([kunci(id, t)]);
    else setModal({ jenis: "atur", sel: [{ karyawanId: id, tanggal: t }] });
  };

  const selDipilih = (): SelInput[] =>
    [...dipilih].map((k) => {
      const [id, t] = k.split("|");
      return { karyawanId: Number(id), tanggal: t };
    });

  const selesai = () => {
    setModal(null);
    setDipilih(new Set());
    router.refresh();
  };

  /** Shift Utama karyawan untuk hari pada tanggal itu (untuk info di modal). */
  const shiftUtama = (karyawanId: number, tanggal: string): ShiftMaster | null => {
    const k = data.karyawan.find((x) => x.id === karyawanId);
    const pola = k?.polaId ? polaById.get(k.polaId) : data.pola.find((p) => p.isDefault);
    const sid = pola?.hari[hariDariYmd(tanggal)];
    return sid ? (masterById.get(sid) ?? null) : null;
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Bulan & filter */}
      <div className={`${kartu} p-4 flex flex-col xl:flex-row gap-3 xl:items-center justify-between`}>
        <div className="flex items-center gap-2">
          <button className={btnGhost} onClick={() => pindahBulan(geserBulan(data.bulan, -1))} aria-label="Bulan sebelumnya">
            <span className="material-symbols-outlined text-[18px]">chevron_left</span>
          </button>
          <input
            type="month"
            value={data.bulan}
            onChange={(e) => e.target.value && pindahBulan(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold"
          />
          <button className={btnGhost} onClick={() => pindahBulan(geserBulan(data.bulan, 1))} aria-label="Bulan berikutnya">
            <span className="material-symbols-outlined text-[18px]">chevron_right</span>
          </button>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 ml-1">
            {labelBulan(data.bulan)} · {jumlahKhusus} jadwal diatur khusus
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={org} onChange={(e) => setOrg(e.target.value)} className={`${inputBase} w-auto`}>
            <option value="">Semua Organisasi</option>
            {daftarOrg.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <select value={jenis} onChange={(e) => setJenis(e.target.value as typeof jenis)} className={`${inputBase} w-auto`}>
            <option value="">Semua Jenis Jadwal</option>
            <option value="tetap">Jadwal Tetap</option>
            <option value="shift">Livestreamer / Shift</option>
          </select>
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama / ID..." className={`${inputBase} w-48`} />
          <button
            className={modePilih ? btnPrimary : btnGhost}
            onClick={() => {
              setModePilih(!modePilih);
              setDipilih(new Set());
            }}
          >
            <span className="material-symbols-outlined text-[18px]">{modePilih ? "check_box" : "select_all"}</span>
            {modePilih ? "Mode Pilih Banyak: Aktif" : "Pilih Banyak"}
          </button>
        </div>
      </div>

      {/* Keterangan */}
      <div className="flex flex-wrap gap-2 items-center text-[11px] text-slate-500 dark:text-slate-400">
        {data.master
          .filter((m) => m.aktif)
          .map((m) => (
            <ChipShift key={m.id} shift={m} kecil />
          ))}
        <span className="ml-1">
          Sel bergaris tebal = diatur khusus tanggal itu · <b>*</b> = jamnya diubah · sel pudar = mengikuti Shift Utama ·{" "}
          {modePilih ? "klik sel / nama / tanggal untuk memilih" : "klik sel untuk mengubah"}
        </span>
      </div>

      {/* Grid */}
      <div className={`${kartu} overflow-hidden`}>
        {tampil.length === 0 ? (
          <Kosong ikon="group_off" judul="Tidak ada karyawan" teks="Ubah filter atau kata kunci pencarian." />
        ) : (
          <div className="overflow-auto max-h-[70vh]">
            <table className="border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className="sticky left-0 z-30 bg-slate-50 dark:bg-slate-900 border-b border-r border-slate-200 dark:border-slate-700 px-3 py-2 text-left min-w-[200px]">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Karyawan ({tampil.length})</span>
                  </th>
                  {data.tanggal.map((t) => {
                    const h = hariDariYmd(t);
                    const hariIni = t === data.hariIni;
                    return (
                      <th
                        key={t}
                        onClick={() => modePilih && toggle(tampil.map((k) => kunci(k.id, t)))}
                        className={`border-b border-slate-200 dark:border-slate-700 px-0.5 py-1.5 text-center min-w-[42px] ${
                          hariIni ? "bg-brand-600 text-white" : h === 0 ? "bg-rose-50 dark:bg-rose-500/10 text-rose-600" : "bg-slate-50 dark:bg-slate-900 text-slate-500"
                        } ${modePilih ? "cursor-pointer hover:brightness-95" : ""}`}
                        title={labelTanggal(t)}
                      >
                        <div className="text-[10px] font-bold">{HARI_SINGKAT[h]}</div>
                        <div className="text-sm font-extrabold">{Number(t.slice(8))}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {tampil.map((k) => {
                  const pola = k.polaId ? polaById.get(k.polaId) : undefined;
                  return (
                    <tr key={k.id} className="group">
                      <td
                        onClick={() => modePilih && toggle(data.tanggal.map((t) => kunci(k.id, t)))}
                        className={`sticky left-0 z-10 bg-white dark:bg-slate-800 group-hover:bg-slate-50 dark:group-hover:bg-slate-700/60 border-b border-r border-slate-100 dark:border-slate-700 px-3 py-1.5 ${
                          modePilih ? "cursor-pointer" : ""
                        }`}
                      >
                        <div className="font-bold text-[13px] text-slate-800 dark:text-white truncate max-w-[220px]">{k.nama}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[220px]">
                          {pola ? pola.nama : "Shift Utama: default"}
                          {k.organisasi ? ` · ${k.organisasi}` : ""}
                        </div>
                      </td>
                      {data.tanggal.map((t) => {
                        const key = kunci(k.id, t);
                        const c = data.sel[key];
                        const w = warnaShift(c?.w);
                        const khusus = c?.b === "t";
                        const pilih = dipilih.has(key);
                        return (
                          <td key={t} className={`border-b border-slate-100 dark:border-slate-700/60 p-0.5 ${t === data.hariIni ? "bg-brand-50/60 dark:bg-brand-500/5" : ""}`}>
                            <button
                              onClick={() => klikSel(k.id, t)}
                              title={`${labelTanggal(t)}\n${teksSel(c)}\n${c ? LABEL_SUMBER_SEL[c.b] : ""}${c?.c ? `\nAlasan: ${c.c}` : ""}${c?.a ? "\nSudah absen" : ""}`}
                              className={`w-full h-8 rounded-md text-[11px] font-extrabold tabular-nums transition ${w.sel} ${
                                khusus ? "ring-2 ring-inset ring-slate-700/60 dark:ring-white/70" : "opacity-60 hover:opacity-100"
                              } ${pilih ? "outline outline-2 outline-offset-1 outline-brand-600 !opacity-100" : ""}`}
                            >
                              {c?.k ?? "?"}
                              {c?.x ? "*" : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bar aksi mode pilih */}
      {modePilih && dipilih.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[80] flex flex-wrap items-center gap-2 bg-slate-900 text-white rounded-2xl shadow-2xl px-4 py-3">
          <span className="text-sm font-bold mr-2">{dipilih.size} sel dipilih</span>
          <button className={btnPrimary} onClick={() => setModal({ jenis: "atur", sel: selDipilih() })}>
            <span className="material-symbols-outlined text-[18px]">edit_calendar</span> Atur Shift
          </button>
          <button className={btnGhost} onClick={() => setModal({ jenis: "kembali", sel: selDipilih() })}>
            <span className="material-symbols-outlined text-[18px]">undo</span> Kembalikan ke Shift Utama
          </button>
          <button className="h-10 px-3 text-xs font-bold text-slate-300 hover:text-white" onClick={() => setDipilih(new Set())}>
            Batal pilih
          </button>
        </div>
      )}

      {modal?.jenis === "atur" && (
        <ModalAturShift
          sel={modal.sel}
          data={data}
          namaKaryawan={namaKaryawan}
          shiftUtama={shiftUtama}
          onClose={() => setModal(null)}
          onSaved={selesai}
        />
      )}
      {modal?.jenis === "kembali" && <ModalKembali sel={modal.sel} data={data} onClose={() => setModal(null)} onSaved={selesai} />}
    </div>
  );
}

function ModalAturShift({
  sel,
  data,
  namaKaryawan,
  shiftUtama,
  onClose,
  onSaved,
}: {
  sel: SelInput[];
  data: DataJadwalShift;
  namaKaryawan: Map<number, string>;
  shiftUtama: (karyawanId: number, tanggal: string) => ShiftMaster | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showAlert } = useAlert();
  const satu = sel.length === 1 ? sel[0] : null;
  const selSekarang = satu ? data.sel[kunci(satu.karyawanId, satu.tanggal)] : undefined;
  const utama = satu ? shiftUtama(satu.karyawanId, satu.tanggal) : null;
  const aktif = data.master.filter((m) => m.aktif || m.id === selSekarang?.s);

  const awal = aktif.find((m) => m.id === selSekarang?.s) ?? aktif.find((m) => !m.libur) ?? aktif[0];
  const [shiftId, setShiftId] = useState<number | null>(awal?.id ?? null);
  const [masuk, setMasuk] = useState(selSekarang && !selSekarang.l && selSekarang.s === awal?.id ? selSekarang.m : jamPendek(awal?.masuk));
  const [pulang, setPulang] = useState(selSekarang && !selSekarang.l && selSekarang.s === awal?.id ? selSekarang.p : jamPendek(awal?.pulang));
  const [alasan, setAlasan] = useState("");
  const [busy, setBusy] = useState(false);

  const shift = aktif.find((m) => m.id === shiftId);
  const jumlahAbsen = sel.filter((s) => data.sel[kunci(s.karyawanId, s.tanggal)]?.a).length;
  const jamBeda = shift && !shift.libur && (masuk !== jamPendek(shift.masuk) || pulang !== jamPendek(shift.pulang));

  const pilihShift = (m: ShiftMaster) => {
    setShiftId(m.id);
    setMasuk(jamPendek(m.masuk));
    setPulang(jamPendek(m.pulang));
  };

  const geser = (menit: number) => {
    const m = geserJam(normalJam(masuk), menit);
    const p = pulang ? geserJam(normalJam(pulang), menit) : null;
    if (!m || (pulang && !p)) {
      showAlert("Jam hasil geser keluar dari hari yang sama (shift lewat tengah malam belum didukung).", "error");
      return;
    }
    setMasuk(m.slice(0, 5));
    setPulang(p ? p.slice(0, 5) : "");
  };

  const simpan = async () => {
    if (!shift) return;
    if (alasan.trim().length < 3) {
      showAlert("Isi alasan perubahan dulu (mis. pengajuan via WA).", "error");
      return;
    }
    setBusy(true);
    const res = await simpanSelKalender({ sel, shiftId: shift.id, masuk: shift.libur ? null : masuk, pulang: shift.libur ? null : pulang, alasan });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      onSaved();
    }
  };

  const kembali = async () => {
    if (!satu) return;
    if (alasan.trim().length < 3) {
      showAlert("Isi alasan perubahan dulu.", "error");
      return;
    }
    setBusy(true);
    const res = await kembalikanSelKalender({ sel, alasan });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      onSaved();
    }
  };

  const subjudul = satu ? (
    <>
      <b>{namaKaryawan.get(satu.karyawanId)}</b> · {HARI[hariDariYmd(satu.tanggal)]}, {labelTanggal(satu.tanggal).split(", ")[1]}
    </>
  ) : (
    `${sel.length} sel dipilih (${new Set(sel.map((s) => s.karyawanId)).size} karyawan)`
  );

  return (
    <Modal judul={satu ? "Ubah Jadwal" : "Atur Shift Banyak Sel"} subjudul={subjudul} onClose={onClose} lebar="max-w-2xl">
      <div className="p-6 space-y-5">
        {satu && (
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/40 p-3">
              <p className={labelKecil}>Jadwal sekarang</p>
              <p className="font-extrabold">{teksSel(selSekarang)}</p>
              <p className="text-xs text-slate-500 mt-0.5">{selSekarang ? LABEL_SUMBER_SEL[selSekarang.b] : "-"}</p>
              {selSekarang?.c && <p className="text-xs text-slate-500 mt-1 italic">Alasan: {selSekarang.c}</p>}
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/40 p-3">
              <p className={labelKecil}>Shift Utama hari ini</p>
              {utama ? <ChipShift shift={utama} kecil /> : <p className="text-slate-400">Belum diatur (jam default)</p>}
            </div>
          </div>
        )}

        <div>
          <p className={labelKecil}>Pilih shift</p>
          <div className="flex flex-wrap gap-2">
            {aktif.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pilihShift(m)}
                className={`rounded-xl p-0.5 transition ${shiftId === m.id ? "ring-2 ring-brand-600" : "ring-1 ring-transparent hover:ring-slate-300"}`}
              >
                <ChipShift shift={m} />
              </button>
            ))}
          </div>
        </div>

        {shift && !shift.libur && (
          <div className="space-y-3">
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
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnGhost} onClick={() => geser(-60)}>
                Maju 1 jam
              </button>
              <button type="button" className={btnGhost} onClick={() => geser(60)}>
                Mundur 1 jam
              </button>
              <button type="button" className={btnGhost} onClick={() => geser(120)}>
                Mundur 2 jam
              </button>
              {jamBeda && (
                <button type="button" className={btnGhost} onClick={() => pilihShift(shift)}>
                  Kembalikan jam {shift.kode}
                </button>
              )}
            </div>
            {jamBeda && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Jam berbeda dari jam bawaan {shift.nama} ({jamPendek(shift.masuk)}
                {shift.pulang ? `–${jamPendek(shift.pulang)}` : ""}); berlaku khusus untuk tanggal yang dipilih.
              </p>
            )}
          </div>
        )}

        <div>
          <label className={labelKecil}>Alasan perubahan (wajib)</label>
          <textarea
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            maxLength={255}
            rows={2}
            placeholder="Mis. pengajuan via WA: masuk mundur 2 jam karena urusan keluarga"
            className={`${inputBase} h-auto py-2 resize-none`}
          />
        </div>

        {jumlahAbsen > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 p-3 text-xs">
            {satu ? "Karyawan ini sudah absen di tanggal tersebut." : `${jumlahAbsen} sel sudah ada absennya.`} Status Terlambat &amp; Pulang Cepat akan
            dihitung ulang dengan jadwal baru dan dicatat di Riwayat.
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <div>
            {satu && selSekarang?.b === "t" && (
              <button className={btnDanger} onClick={kembali} disabled={busy}>
                <span className="material-symbols-outlined text-[18px]">undo</span> Kembalikan ke Shift Utama
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={onClose} disabled={busy}>
              Batal
            </button>
            <button className={btnPrimary} onClick={simpan} disabled={busy || !shift}>
              {busy ? "Menyimpan..." : "Simpan Jadwal"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ModalKembali({ sel, data, onClose, onSaved }: { sel: SelInput[]; data: DataJadwalShift; onClose: () => void; onSaved: () => void }) {
  const { showAlert } = useAlert();
  const [alasan, setAlasan] = useState("");
  const [busy, setBusy] = useState(false);
  const khusus = sel.filter((s) => data.sel[kunci(s.karyawanId, s.tanggal)]?.b === "t").length;

  const simpan = async () => {
    if (alasan.trim().length < 3) {
      showAlert("Isi alasan perubahan dulu.", "error");
      return;
    }
    setBusy(true);
    const res = await kembalikanSelKalender({ sel, alasan });
    setBusy(false);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Tersimpan.", "success");
      onSaved();
    }
  };

  return (
    <Modal judul="Kembalikan ke Shift Utama" subjudul={`${sel.length} sel dipilih, ${khusus} di antaranya diatur khusus`} onClose={onClose}>
      <div className="p-6 space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Jadwal khusus di sel terpilih dihapus, sehingga tanggal itu kembali mengikuti Shift Utama karyawan. Sel yang sudah mengikuti Shift Utama
          tidak berubah.
        </p>
        <div>
          <label className={labelKecil}>Alasan perubahan (wajib)</label>
          <textarea value={alasan} onChange={(e) => setAlasan(e.target.value)} maxLength={255} rows={2} className={`${inputBase} h-auto py-2 resize-none`} />
        </div>
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button className={btnPrimary} onClick={simpan} disabled={busy || khusus === 0}>
            {busy ? "Menyimpan..." : `Kembalikan ${khusus} sel`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
