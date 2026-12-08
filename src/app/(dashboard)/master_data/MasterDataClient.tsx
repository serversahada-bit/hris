"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import { PANGKAT_APPROVER } from "@/lib/pangkat";
import { gantiNilaiKaryawan, hapusItemMaster, tambahItemMaster, ubahItemMaster } from "@/app/actions/masterData";
import type { DaftarMaster, DaftarPangkat, NilaiLepas } from "./page";

const inputBase =
  "w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
const btnPrimary =
  "h-10 px-4 rounded-xl bg-brand-600 text-white text-xs font-extrabold hover:bg-brand-700 transition disabled:opacity-60 shrink-0";
const btnGhost =
  "h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition disabled:opacity-60";

const JUDUL: Record<string, { label: string; icon: string; contoh: string; info: string }> = {
  organisasi: { label: "Organisasi", icon: "corporate_fare", contoh: "mis. Marketing", info: "Divisi besar, mis. Marketing, IT, Human Capital." },
  posisi: { label: "Posisi", icon: "work", contoh: "mis. Advertiser", info: "Departemen di dalam organisasi, mis. Advertiser, Content Creator." },
};

type Hasil = { success?: boolean; error?: string; message?: string };

function useAksi() {
  const router = useRouter();
  const { showAlert } = useAlert();
  const [busy, setBusy] = useState<string | null>(null);

  const jalankan = async (kunci: string, aksi: (fd: FormData) => Promise<Hasil>, data: Record<string, string>) => {
    setBusy(kunci);
    const fd = new FormData();
    for (const [k, v] of Object.entries(data)) fd.set(k, v);
    const res = await aksi(fd);
    setBusy(null);
    if (res.error) {
      showAlert(res.error, "error");
      return false;
    }
    if (res.message) showAlert(res.message, "success");
    router.refresh();
    return true;
  };

  return { busy, jalankan };
}

function BagianLepas({
  jenis,
  lepas,
  pilihan,
  bisaTambah,
}: {
  jenis: string;
  lepas: NilaiLepas[];
  pilihan: string[];
  bisaTambah: boolean;
}) {
  const { busy, jalankan } = useAksi();
  const [target, setTarget] = useState<Record<string, string>>({});

  if (lepas.length === 0) return null;

  return (
    <div className="mt-5 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4">
      <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
        <span className="material-symbols-outlined text-[16px]">warning</span>
        Dipakai karyawan aktif tapi belum ada di daftar
      </p>
      <p className="text-[11px] text-amber-700/80 dark:text-amber-300/70 mt-1">
        {bisaTambah ? "Tambahkan ke daftar, atau ganti" : "Ganti"} ke salah satu pilihan supaya data seragam. Kalau dibiarkan, data karyawan tetap
        tersimpan apa adanya.
      </p>
      <ul className="mt-3 space-y-2">
        {lepas.map((n) => {
          const kunci = `${jenis}:${n.nama}`;
          return (
            <li key={n.nama} className="flex flex-col gap-2 bg-white dark:bg-slate-800 rounded-xl px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-bold text-sm text-slate-800 dark:text-slate-100">{n.nama}</span>
                <span className="text-xs text-slate-500 whitespace-nowrap">{n.jumlah} karyawan</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {bisaTambah && (
                  <button
                    className={btnGhost}
                    disabled={busy !== null}
                    onClick={() => jalankan(kunci, tambahItemMaster, { jenis, nama: n.nama })}
                  >
                    + Tambah ke daftar
                  </button>
                )}
                <select
                  value={target[n.nama] ?? ""}
                  onChange={(e) => setTarget((t) => ({ ...t, [n.nama]: e.target.value }))}
                  className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs flex-1 min-w-[140px]"
                  disabled={pilihan.length === 0}
                >
                  <option value="">{pilihan.length === 0 ? "Daftar masih kosong" : "Ganti menjadi..."}</option>
                  {pilihan.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <button
                  className={btnGhost}
                  disabled={busy !== null || !target[n.nama]}
                  onClick={() => {
                    const ke = target[n.nama];
                    if (!confirm(`Ganti "${n.nama}" menjadi "${ke}" untuk ${n.jumlah} karyawan aktif (dan karyawan non-aktif yang memakai nilai sama)?`)) return;
                    jalankan(kunci, gantiNilaiKaryawan, { jenis, dari: n.nama, ke });
                  }}
                >
                  Ganti
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function KartuDaftar({ data }: { data: DaftarMaster }) {
  const { busy, jalankan } = useAksi();
  const [baru, setBaru] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editNama, setEditNama] = useState("");
  const judul = JUDUL[data.jenis];

  const simpanBaru = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await jalankan("tambah", tambahItemMaster, { jenis: data.jenis, nama: baru })) setBaru("");
  };

  const simpanEdit = async (id: number, lama: string, jumlah: number) => {
    const nama = editNama.trim();
    if (!nama || nama === lama) {
      setEditId(null);
      return;
    }
    if (jumlah > 0 && !confirm(`Ganti "${lama}" menjadi "${nama}"? ${jumlah} karyawan aktif yang memakai "${lama}" ikut diganti.`)) return;
    if (await jalankan(`edit:${id}`, ubahItemMaster, { id: String(id), nama })) setEditId(null);
  };

  return (
    <section className="rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="material-symbols-outlined text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-500/10 rounded-xl p-2">{judul.icon}</span>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{judul.label}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{judul.info}</p>
        </div>
      </div>

      <form onSubmit={simpanBaru} className="mt-5 flex gap-2">
        <input value={baru} onChange={(e) => setBaru(e.target.value)} placeholder={`Tambah ${judul.label.toLowerCase()} (${judul.contoh})`} className={inputBase} />
        <button type="submit" className={btnPrimary} disabled={busy !== null || !baru.trim()}>
          Tambah
        </button>
      </form>

      <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-700/60">
        {data.items.length === 0 && <li className="py-6 text-center text-sm text-slate-400">Daftar masih kosong.</li>}
        {data.items.map((item) => (
          <li key={item.id} className="py-2.5 flex items-center gap-3">
            {editId === item.id ? (
              <>
                <input
                  autoFocus
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") simpanEdit(item.id, item.nama, item.jumlah);
                    if (e.key === "Escape") setEditId(null);
                  }}
                  className={inputBase}
                />
                <button className={btnGhost} disabled={busy !== null} onClick={() => simpanEdit(item.id, item.nama, item.jumlah)}>
                  Simpan
                </button>
                <button className={btnGhost} onClick={() => setEditId(null)}>
                  Batal
                </button>
              </>
            ) : (
              <>
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-sm text-slate-800 dark:text-slate-100 break-words">{item.nama}</span>
                  <span className="text-xs text-slate-400 ml-2">{item.jumlah} karyawan</span>
                </div>
                <button
                  className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                  title="Ganti nama"
                  onClick={() => {
                    setEditId(item.id);
                    setEditNama(item.nama);
                  }}
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                </button>
                <button
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
                  title="Hapus dari daftar"
                  disabled={busy !== null}
                  onClick={() => {
                    const pesan =
                      item.jumlah > 0
                        ? `Hapus "${item.nama}" dari daftar? ${item.jumlah} karyawan yang memakainya TIDAK berubah, tapi saat diedit akan muncul keterangan "belum ada di daftar".`
                        : `Hapus "${item.nama}" dari daftar?`;
                    if (confirm(pesan)) jalankan(`hapus:${item.id}`, hapusItemMaster, { id: String(item.id) });
                  }}
                >
                  <span className="material-symbols-outlined text-[18px]">delete</span>
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {data.kosong > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          <b>{data.kosong}</b> karyawan aktif belum punya {judul.label.toLowerCase()}. Isi lewat Data Karyawan.
        </p>
      )}

      <BagianLepas jenis={data.jenis} lepas={data.lepas} pilihan={data.items.map((i) => i.nama)} bisaTambah />
    </section>
  );
}

function KartuPangkat({ data }: { data: DaftarPangkat }) {
  return (
    <section className="rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="material-symbols-outlined text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-500/10 rounded-xl p-2">military_tech</span>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            Pangkat
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-[10px] font-extrabold uppercase text-slate-500 flex items-center gap-1">
              <span className="material-symbols-outlined text-[12px]">lock</span>
              Dikunci
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tingkatan karyawan. Dipakai untuk hak approve di Great (Koordinator, SPV &amp; Manager), isian data pekerjaan, dan sasaran Peraturan/Pengumuman, jadi
            daftarnya tidak bisa diubah.
          </p>
        </div>
      </div>

      <ul className="mt-5 divide-y divide-slate-100 dark:divide-slate-700/60">
        {data.items.map((item) => (
          <li key={item.nama} className="py-2.5 flex items-center gap-3">
            <span className="flex-1 font-semibold text-sm text-slate-800 dark:text-slate-100">{item.nama}</span>
            {(PANGKAT_APPROVER as readonly string[]).includes(item.nama) && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                Bisa approve
              </span>
            )}
            <span className="text-xs text-slate-400 w-24 text-right">{item.jumlah} karyawan</span>
          </li>
        ))}
      </ul>

      {data.kosong > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          <b>{data.kosong}</b> karyawan aktif belum punya pangkat. Selama kosong, hak approve di Great masih dibaca dari Jabatan lama.
        </p>
      )}

      <BagianLepas jenis="pangkat" lepas={data.lepas} pilihan={data.items.map((i) => i.nama)} bisaTambah={false} />
    </section>
  );
}

export default function MasterDataClient({ daftar, pangkat }: { daftar: DaftarMaster[]; pangkat: DaftarPangkat }) {
  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Master Data</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          Daftar pilihan dropdown di Data Karyawan. Ganti nama item akan ikut mengganti data karyawan yang memakainya; hapus item tidak
          mengubah data karyawan. Jabatan diisi bebas, jadi tidak punya daftar.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6 items-start">
        {daftar.map((d) => (
          <KartuDaftar key={d.jenis} data={d} />
        ))}
        <KartuPangkat data={pangkat} />
      </div>
    </div>
  );
}
