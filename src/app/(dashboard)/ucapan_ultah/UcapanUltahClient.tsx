"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteUcapanOtomatis, hapusUcapanTerkirim, saveUcapanOtomatis } from "@/app/actions/ucapanUltah";
import { useAlert } from "@/components/AlertProvider";
import { PILIHAN_JAM, PILIHAN_MENIT } from "@/lib/ucapanUltahJam";
import type { KaryawanOption, PengirimItem, RiwayatItem, UltahItem } from "./page";

const labelClass = "text-[11px] font-extrabold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400";
const fieldClass =
  "mt-2 w-full px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
const selectJamClass =
  "h-11 w-24 px-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
const cardClass = "rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm";

const STATUS_LABEL: Record<RiwayatItem["status"], { label: string; className: string }> = {
  terkirim: { label: "Terkirim", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" },
  dilewati: { label: "Dilewati", className: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" },
  dihapus: { label: "Dihapus", className: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300" },
  proses: { label: "Proses", className: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300" },
};

function formatTanggal(ymd: string, weekday = false) {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Intl.DateTimeFormat("id-ID", {
    ...(weekday ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

type Props = {
  pengirim: PengirimItem[];
  karyawan: KaryawanOption[];
  mendatang: UltahItem[];
  riwayat: RiwayatItem[];
  gagalMuat: boolean;
  cronSiap: boolean;
  /** Jam kirim awal untuk pengirim baru (HH:MM). */
  jamDefault: string;
  ucapanMax: number;
};

type FormState = { id: number; karyawanId: string; nama: string; komentar: string; jam: string; menit: string; isAktif: boolean };

function formKosong(jamDefault: string): FormState {
  const [jam, menit] = jamDefault.split(":");
  return { id: 0, karyawanId: "", nama: "", komentar: "", jam, menit, isAktif: true };
}

export default function UcapanUltahClient({ pengirim, karyawan, mendatang, riwayat, gagalMuat, cronSiap, jamDefault, ucapanMax }: Props) {
  const router = useRouter();
  const { showAlert } = useAlert();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<FormState>(() => formKosong(jamDefault));
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const sudahDipilih = new Set(pengirim.map((p) => p.karyawanId));
  const pilihan = karyawan.filter((k) => !sudahDipilih.has(k.id));
  const jumlahAktif = pengirim.filter((p) => p.isAktif && !p.karyawanNonAktif).length;

  const openCreate = () => {
    setForm(formKosong(jamDefault));
    setFormError("");
    setIsModalOpen(true);
  };

  const openEdit = (item: PengirimItem) => {
    const [jam, menit] = item.jamKirim.split(":");
    setForm({ id: item.id, karyawanId: String(item.karyawanId), nama: item.nama, komentar: item.komentar, jam, menit, isAktif: item.isAktif });
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError("");
    const result = await saveUcapanOtomatis(new FormData(e.currentTarget));
    if (result?.error) {
      setFormError(result.error);
    } else {
      setIsModalOpen(false);
      router.refresh();
      showAlert("Pengaturan ucapan tersimpan.", "success");
    }
    setIsSubmitting(false);
  };

  const jalankan = async (key: string, pesan: string, action: (fd: FormData) => Promise<{ error?: string } | undefined>, id: number) => {
    if (!confirm(pesan)) return;
    setBusyKey(key);
    const formData = new FormData();
    formData.set("id", String(id));
    const result = await action(formData);
    if (result?.error) showAlert(result.error, "error");
    else router.refresh();
    setBusyKey(null);
  };

  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Ucapan Ultah Otomatis</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-3xl">
            Karyawan di daftar ini otomatis mengucapkan selamat ulang tahun ke setiap karyawan aktif yang berulang tahun, pada jam kirim
            masing-masing (WIB, ketepatan sekitar 5 menit). Ucapannya tampil di kartu ulang tahun pada Timeline Great, sama seperti
            ucapan yang diketik sendiri.
          </p>
        </div>
        <button
          onClick={openCreate}
          disabled={pilihan.length === 0}
          className="h-11 px-6 rounded-2xl font-extrabold text-white bg-gradient-to-r from-brand-700 to-brand-500 hover:opacity-95 disabled:opacity-50 transition shrink-0"
        >
          + Tambah Pengirim
        </button>
      </div>

      {gagalMuat && (
        <div className="rounded-2xl px-4 py-3 text-sm bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-100 dark:border-rose-800/40">
          Gagal memuat data. Coba muat ulang halaman.
        </div>
      )}
      {!cronSiap && (
        <div className="rounded-2xl px-4 py-3 text-sm bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-100 dark:border-amber-800/40">
          CRON_SECRET belum diset di server ini, jadi ucapan otomatis belum akan terkirim. Ucapan dikirim oleh Scheduled Task yang
          memanggil /api/cron/push-pengumuman tiap 5 menit.
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Daftar pengirim */}
        <section className={`${cardClass} xl:col-span-2 overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="font-extrabold text-slate-900 dark:text-white">Pengirim Otomatis</div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{jumlahAktif} aktif</span>
          </div>
          {pengirim.length === 0 ? (
            <div className="text-center py-14 px-6">
              <span className="material-symbols-outlined text-5xl mb-3 text-slate-300 dark:text-slate-600">cake</span>
              <div className="font-extrabold text-slate-800 dark:text-slate-200">Belum ada pengirim</div>
              <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">Tambahkan karyawan yang ucapannya ingin dikirim otomatis.</div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {pengirim.map((item) => {
                const berhenti = !item.isAktif || item.karyawanNonAktif;
                return (
                  <li key={item.id} className={`p-5 flex flex-col sm:flex-row sm:items-start gap-4 ${berhenti ? "opacity-60" : ""}`}>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 dark:text-white">{item.nama}</span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 text-[11px] font-extrabold">
                          <span className="material-symbols-outlined text-[14px]">schedule</span>
                          {item.jamKirim} WIB
                        </span>
                        {item.jabatan && <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{item.jabatan}</span>}
                        {item.karyawanNonAktif ? (
                          <span className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[10px] font-extrabold uppercase tracking-wider">
                            Karyawan Non-Aktif
                          </span>
                        ) : (
                          !item.isAktif && (
                            <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 text-[10px] font-extrabold uppercase tracking-wider">
                              Nonaktif
                            </span>
                          )
                        )}
                      </div>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words rounded-2xl bg-rose-50/60 dark:bg-slate-900/40 border border-rose-100 dark:border-slate-700 px-4 py-3">
                        {item.komentar}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => openEdit(item)}
                        className="h-9 px-4 rounded-2xl bg-brand-600 text-white text-xs font-extrabold hover:bg-brand-700 transition"
                      >
                        Edit
                      </button>
                      <button
                        disabled={busyKey === `p${item.id}`}
                        onClick={() =>
                          jalankan(
                            `p${item.id}`,
                            `Hapus ${item.nama} dari pengirim otomatis? Ucapan yang sudah terkirim tidak ikut terhapus.`,
                            deleteUcapanOtomatis,
                            item.id
                          )
                        }
                        className="h-9 px-4 rounded-2xl bg-rose-600 text-white text-xs font-extrabold hover:bg-rose-700 disabled:opacity-60 transition"
                      >
                        {busyKey === `p${item.id}` ? "..." : "Hapus"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Ulang tahun mendatang */}
        <section className={`${cardClass} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700">
            <div className="font-extrabold text-slate-900 dark:text-white">Ulang Tahun 30 Hari ke Depan</div>
          </div>
          {mendatang.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">Tidak ada karyawan yang berulang tahun.</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700 max-h-[420px] overflow-y-auto">
              {mendatang.map((u) => (
                <li key={`${u.id}-${u.tanggal}`} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{u.nama}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{formatTanggal(u.tanggal, true)}</div>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      u.hariLagi === 0
                        ? "bg-rose-500 text-white"
                        : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300"
                    }`}
                  >
                    {u.hariLagi === 0 ? "🎉 Hari ini" : `${u.hariLagi} hari lagi`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Riwayat */}
      <section className={`${cardClass} overflow-hidden`}>
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700">
          <div className="font-extrabold text-slate-900 dark:text-white">Riwayat Ucapan Otomatis</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Ucapan yang dihapus tidak dikirim ulang. &quot;Dilewati&quot; artinya pengirim sudah mengucapkan sendiri lewat Great.
          </div>
        </div>
        {riwayat.length === 0 ? (
          <div className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">Belum ada ucapan otomatis yang dikirim.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/40">
                  <th className="px-5 py-3 font-extrabold whitespace-nowrap">Tanggal</th>
                  <th className="px-5 py-3 font-extrabold">Pengirim</th>
                  <th className="px-5 py-3 font-extrabold">Untuk</th>
                  <th className="px-5 py-3 font-extrabold">Ucapan</th>
                  <th className="px-5 py-3 font-extrabold">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {riwayat.map((r) => {
                  const status = STATUS_LABEL[r.status] ?? STATUS_LABEL.proses;
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="px-5 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {formatTanggal(r.tanggal)}
                        {r.jam && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{r.jam} WIB</div>}
                      </td>
                      <td className="px-5 py-3 font-bold text-slate-900 dark:text-white">{r.pengirim}</td>
                      <td className="px-5 py-3 font-bold text-slate-900 dark:text-white">{r.penerima}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300 min-w-[240px] whitespace-pre-wrap break-words">{r.komentar}</td>
                      <td className="px-5 py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${status.className}`}>
                          {status.label}
                        </span>
                        {r.keterangan && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">{r.keterangan}</div>}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {r.status === "terkirim" && (
                          <button
                            disabled={busyKey === `r${r.id}`}
                            onClick={() =>
                              jalankan(
                                `r${r.id}`,
                                `Hapus ucapan ${r.pengirim} untuk ${r.penerima}? Ucapan hilang dari Great dan tidak dikirim ulang.`,
                                hapusUcapanTerkirim,
                                r.id
                              )
                            }
                            className="h-8 px-3 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-extrabold disabled:opacity-60 transition"
                          >
                            {busyKey === `r${r.id}` ? "..." : "Hapus"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isModalOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsModalOpen(false)} />
          <div className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{form.id ? "Edit Ucapan Otomatis" : "Tambah Pengirim"}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {formError && (
                <div className="rounded-2xl px-4 py-3 text-sm bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-100 dark:border-rose-800/40">
                  {formError}
                </div>
              )}

              <input type="hidden" name="id" value={form.id} />

              <div>
                <label className={labelClass}>Karyawan Pengirim</label>
                {form.id ? (
                  <div className={`${fieldClass} h-11 flex items-center font-bold bg-slate-50 dark:bg-slate-900/60`}>{form.nama}</div>
                ) : (
                  <select
                    name="karyawan_id"
                    required
                    value={form.karyawanId}
                    onChange={(e) => setForm({ ...form, karyawanId: e.target.value })}
                    className={`${fieldClass} h-11`}
                  >
                    <option value="">Pilih karyawan...</option>
                    {pilihan.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                        {k.jabatan ? ` — ${k.jabatan}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className={labelClass}>Ucapan</label>
                <textarea
                  name="komentar"
                  required
                  rows={4}
                  maxLength={ucapanMax}
                  value={form.komentar}
                  onChange={(e) => setForm({ ...form, komentar: e.target.value })}
                  placeholder="Contoh: Barakallah fii umrik, semoga sehat dan sukses selalu 🤲"
                  className={`${fieldClass} py-3`}
                />
                <div className="flex justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  <span>Teks ini dikirim apa adanya ke setiap karyawan yang berulang tahun.</span>
                  <span className="shrink-0 font-bold">
                    {form.komentar.length}/{ucapanMax}
                  </span>
                </div>
              </div>

              <div>
                <label className={labelClass}>Jam Kirim (WIB)</label>
                <div className="mt-2 flex items-center gap-2">
                  <select
                    name="jam_kirim_jam"
                    aria-label="Jam"
                    value={form.jam}
                    onChange={(e) => setForm({ ...form, jam: e.target.value })}
                    className={selectJamClass}
                  >
                    {PILIHAN_JAM.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </select>
                  <span className="font-extrabold text-slate-500">:</span>
                  <select
                    name="jam_kirim_menit"
                    aria-label="Menit"
                    value={form.menit}
                    onChange={(e) => setForm({ ...form, menit: e.target.value })}
                    className={selectJamClass}
                  >
                    {PILIHAN_MENIT.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                  Ucapan masuk sekitar 0–5 menit setelah jam ini pada hari ulang tahun. Kalau jam ini sudah lewat hari ini, ucapan untuk
                  yang berulang tahun hari ini langsung dikirim di cron berikutnya. Yang sudah terkirim tidak dikirim ulang.
                </div>
              </div>

              <label className="flex items-start gap-3 cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
                <input
                  type="checkbox"
                  name="is_aktif"
                  value="1"
                  checked={form.isAktif}
                  onChange={(e) => setForm({ ...form, isAktif: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-brand-600"
                />
                <span>
                  <span className="block text-sm font-extrabold text-slate-900 dark:text-white">Aktif</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Matikan untuk menghentikan sementara tanpa menghapus ucapannya.
                  </span>
                </span>
              </label>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="h-11 flex-1 rounded-2xl bg-slate-100 dark:bg-slate-700 font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-11 flex-1 rounded-2xl font-extrabold text-white bg-gradient-to-r from-brand-700 to-brand-500 hover:opacity-95 disabled:opacity-60 transition"
                >
                  {isSubmitting ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
