"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAlert } from "@/components/AlertProvider";
import {
  KELOMPOK,
  KELOMPOK_LABEL,
  KOMPONEN,
  KOMPONEN_LABEL,
  cekNilai,
  diAtasMaks,
  formatAngka,
  formatSkor,
  geserPeriode,
  hitungSkor,
  labelPeriode,
  labelRentang,
  parseAngka,
  pengaturanSama,
  skemaKaryawan,
  skemaSama,
  teksBobot,
  teksSumberBobot,
  tentukanTingkat,
  wajibDiisi,
  type Kelompok,
  type KomponenKey,
  type NilaiKomponen,
  type PengaturanBadge,
  type SkemaNilai,
} from "@/lib/badgeKpi";
import { kirimNotifikasiBadge } from "@/app/actions/nilaiBadge";
import type { BarisNilai } from "@/lib/badgeKpiDb";
import type { DataNilaiBadge } from "./page";
import { ChipBadge, btnGhost, btnPrimary, simpanDenganKonfirmasi } from "./ui";
import ModalNilai from "./ModalNilai";
import ModalImport from "./ModalImport";
import ModalHitungUlang from "./ModalHitungUlang";

type Edit = Partial<Record<KomponenKey, string>>;

const STATUS_LABEL = {
  lengkap: "Lengkap",
  badge_lama: "Badge lama",
  belum_lengkap: "Belum lengkap",
  belum_dinilai: "Belum dinilai",
} as const;
type Status = keyof typeof STATUS_LABEL;

/** Sama dengan statusPenilaian di lib/badgeKpiDb (yang server-only). */
function statusBaris(b: BarisNilai): Status {
  if (b.badge && b.skor !== null) return "lengkap";
  if (b.badge) return "badge_lama";
  return KOMPONEN.some((k) => b.nilai[k] !== null) ? "belum_lengkap" : "belum_dinilai";
}

const teksNilai = (n: number | null) => (n === null ? "" : String(n));

/** Nilai yang sedang tampil (hasil edit kalau ada), sebagai angka; NaN kalau isian bukan angka. */
function nilaiTampil(b: BarisNilai, edit: Edit | undefined): NilaiKomponen {
  const out = { ...b.nilai };
  for (const k of KOMPONEN) if (edit?.[k] !== undefined) out[k] = parseAngka(edit[k]);
  return out;
}

/** Bobot yang dipakai baris ini: yang sudah dikunci, atau (belum ada nilai) dari pengaturan bulan ini sesuai pangkat & organisasinya. */
function skemaBaris(b: BarisNilai, p: PengaturanBadge): SkemaNilai {
  return b.skema ?? skemaKaryawan(p, b.pangkat, b.organisasi);
}

function berubah(b: BarisNilai, edit: Edit | undefined) {
  if (!edit) return false;
  return KOMPONEN.some((k) => edit[k] !== undefined && parseAngka(edit[k]) !== b.nilai[k]);
}

export default function NilaiBadgeClient({ data }: { data: DataNilaiBadge }) {
  const router = useRouter();
  const { showAlert } = useAlert();
  const p: PengaturanBadge = data.pengaturanPeriode ?? data.pengaturanAktif;
  const terkunci = data.pengaturanPeriode !== null;
  const beda = terkunci && !pengaturanSama(data.pengaturanPeriode!, data.pengaturanAktif);
  // Karyawan yang bobotnya terkunci berbeda dari yang akan dipakai kalau dihitung ulang (pindah pangkat/organisasi, atau bobot diubah).
  const pindahSkema = data.baris.filter(
    (b) => b.skema && !skemaSama(b.skema, skemaKaryawan(data.pengaturanAktif, b.pangkat, b.organisasi))
  ).length;

  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [cari, setCari] = useState("");
  const [org, setOrg] = useState("");
  const [filter, setFilter] = useState<string>("");
  const [kelompok, setKelompok] = useState<Kelompok | "">("");
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<{ jenis: "nilai"; id: number } | { jenis: "import" } | { jenis: "hitung" } | null>(null);

  const daftarOrg = useMemo(
    () => [...new Set(data.baris.map((b) => b.organisasi).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id")),
    [data.baris]
  );

  const diubah = data.baris.filter((b) => berubah(b, edits[b.id]));
  const adaSalah = diubah.some((b) => {
    const v = nilaiTampil(b, edits[b.id]);
    return KOMPONEN.some((k) => cekNilai(KOMPONEN_LABEL[k], v[k]));
  });

  // Rekap: badge urut sesuai pengaturan, badge lain (mis. nama lama) setelahnya.
  const rekap = useMemo(() => {
    const perBadge = new Map<string, { nama: string; warna: string | null; jumlah: number }>();
    for (const t of p.tingkat) perBadge.set(t.nama.toLowerCase(), { nama: t.nama, warna: t.warna, jumlah: 0 });
    const status: Record<Status, number> = { lengkap: 0, badge_lama: 0, belum_lengkap: 0, belum_dinilai: 0 };
    for (const b of data.baris) {
      status[statusBaris(b)]++;
      if (!b.badge) continue;
      const key = b.badge.trim().toLowerCase();
      const item = perBadge.get(key) ?? { nama: b.badge.trim(), warna: b.warna, jumlah: 0 };
      item.jumlah++;
      perBadge.set(key, item);
    }
    return { badge: [...perBadge.values()], status };
  }, [data.baris, p.tingkat]);

  const tampil = data.baris.filter((b) => {
    if (org && b.organisasi !== org) return false;
    if (kelompok && skemaBaris(b, p).kelompok !== kelompok) return false;
    if (filter.startsWith("status:") && statusBaris(b) !== filter.slice(7)) return false;
    if (filter.startsWith("badge:") && b.badge?.trim().toLowerCase() !== filter.slice(6)) return false;
    if (filter === "diubah" && !berubah(b, edits[b.id])) return false;
    const q = cari.trim().toLowerCase();
    if (q && !`${b.nama} ${b.idKaryawan} ${b.gelar}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const pindahBulan = (periode: string) => {
    if (!periode || periode === data.periode) return;
    if (diubah.length > 0 && !confirm(`Ada ${diubah.length} perubahan yang belum disimpan. Pindah bulan dan buang perubahan?`)) return;
    router.push(`/nilai_badge?periode=${periode}`);
  };

  const ubahSel = (id: number, k: KomponenKey, value: string) => {
    setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: value } }));
  };

  const simpanSemua = async () => {
    if (adaSalah) {
      showAlert("Masih ada nilai yang tidak sah (ditandai merah). Perbaiki dulu sebelum menyimpan.", "error");
      return;
    }
    setBusy("simpan");
    const res = await simpanDenganKonfirmasi({
      periode: data.periode,
      perubahan: diubah.map((b) => ({ karyawanId: b.id, nilai: edits[b.id] ?? {} })),
    });
    setBusy(null);
    if (!res) return;
    if (res.error) {
      showAlert(res.error, "error");
      return;
    }
    setEdits({});
    if (res.message) showAlert(res.message, "success");
    router.refresh();
  };

  const kirimNotif = async () => {
    if (
      !confirm(
        `Kirim notifikasi badge ${labelPeriode(data.periode)} ke ${data.belumNotif} karyawan yang penilaiannya sudah lengkap dan belum pernah diberi notifikasi?`
      )
    )
      return;
    setBusy("notif");
    const res = await kirimNotifikasiBadge(data.periode);
    setBusy(null);
    if (res.error) showAlert(res.error, "error");
    else {
      showAlert(res.message ?? "Notifikasi dikirim.", "success");
      router.refresh();
    }
  };

  const barisModal = modal?.jenis === "nilai" ? data.baris.find((b) => b.id === modal.id) : undefined;

  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200 pb-24">
      {/* Judul & bulan */}
      <div className="flex flex-col lg:flex-row lg:items-end gap-4 justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Nilai Badge</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-2xl">
            Isi nilai Kinerja, Marketing, dan Perilaku. Skor dan badge dihitung otomatis dan langsung tampil di Great (menu Report
            Karyawan) begitu ketiga nilai lengkap.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className={btnGhost} onClick={() => pindahBulan(geserPeriode(data.periode, -1))} aria-label="Bulan sebelumnya">
            <span className="material-symbols-outlined text-[18px]">chevron_left</span>
          </button>
          <input
            type="month"
            value={data.periode}
            max={data.periodeMaks}
            onChange={(e) => pindahBulan(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold"
          />
          <button
            className={btnGhost}
            onClick={() => pindahBulan(geserPeriode(data.periode, 1))}
            disabled={data.periode >= data.periodeMaks}
            aria-label="Bulan berikutnya"
          >
            <span className="material-symbols-outlined text-[18px]">chevron_right</span>
          </button>
        </div>
      </div>

      {data.daftarPeriode.length > 0 && (
        <div className="flex gap-2 flex-wrap -mt-2">
          <span className="text-xs text-slate-400 self-center">Bulan dengan data:</span>
          {data.daftarPeriode.slice(0, 12).map((per) => (
            <button
              key={per}
              onClick={() => pindahBulan(per)}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                per === data.periode
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:border-slate-300"
              }`}
            >
              {labelPeriode(per)}
            </button>
          ))}
        </div>
      )}

      {data.gagal && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 p-4 text-sm">Data gagal dimuat. Muat ulang halaman.</div>
      )}

      {/* Aksi */}
      <div className="flex flex-wrap gap-2">
        <a className={btnGhost} href={`/api/nilai_badge/template?periode=${data.periode}`}>
          <span className="material-symbols-outlined text-[18px]">download</span> Download Template
        </a>
        <button className={btnGhost} onClick={() => setModal({ jenis: "import" })} disabled={diubah.length > 0}>
          <span className="material-symbols-outlined text-[18px]">upload_file</span> Import Excel
        </button>
        <a className={btnGhost} href={`/api/nilai_badge/export?periode=${data.periode}`}>
          <span className="material-symbols-outlined text-[18px]">table_view</span> Export Rekap
        </a>
        <button className={btnGhost} onClick={() => setModal({ jenis: "hitung" })} disabled={!terkunci || diubah.length > 0}>
          <span className="material-symbols-outlined text-[18px]">calculate</span> Hitung Ulang
        </button>
        <button className={btnGhost} onClick={kirimNotif} disabled={data.belumNotif === 0 || busy !== null}>
          <span className="material-symbols-outlined text-[18px]">notifications_active</span>
          Kirim Notifikasi{data.belumNotif > 0 ? ` (${data.belumNotif})` : ""}
        </button>
        {data.bisaPengaturan && (
          <Link className={btnGhost} href="/nilai_badge/pengaturan">
            <span className="material-symbols-outlined text-[18px]">tune</span> Pengaturan Badge
          </Link>
        )}
      </div>

      {/* Pengaturan bulan ini */}
      <section className="rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-extrabold text-slate-900 dark:text-white">Pengaturan {labelPeriode(data.periode)}</h2>
          {terkunci ? (
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-[10px] font-extrabold uppercase text-slate-500 inline-flex items-center gap-1">
              <span className="material-symbols-outlined text-[12px]">lock</span> Terkunci
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/10 text-[10px] font-extrabold uppercase text-sky-700 dark:text-sky-300">
              Belum terkunci
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {terkunci
            ? "Bulan ini memakai pengaturan yang dikunci saat nilai pertama disimpan. Perubahan di Pengaturan Badge tidak mengubah bulan ini kecuali dihitung ulang."
            : "Pengaturan saat ini akan dikunci untuk bulan ini begitu nilai pertama disimpan."}
        </p>
        {(beda || pindahSkema > 0) && (
          <p className="mt-3 text-xs rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 px-3 py-2">
            {beda ? "Pengaturan Badge saat ini berbeda dari pengaturan bulan ini. " : ""}
            {pindahSkema > 0
              ? `${pindahSkema} karyawan bobotnya berbeda dari pengaturan saat ini (pindah pangkat/organisasi atau bobotnya diubah). `
              : ""}
            Tekan <b>Hitung Ulang</b> kalau ingin menerapkannya ke bulan ini.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {KOMPONEN.map((k) => (
            <span key={k}>
              <b>{KOMPONEN_LABEL[k]}</b> <span className="text-slate-500">maks {formatAngka(p.maks[k])}</span>
            </span>
          ))}
          <span className="text-slate-500">Bobot berbeda per Organisasi &amp; Pangkat, lihat kolom Bobot di tabel.</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="text-left font-extrabold pr-4 py-1">Skor minimal</th>
                {KELOMPOK.map((g) => (
                  <th key={g} className="text-right font-extrabold px-3 py-1">
                    {KELOMPOK_LABEL[g]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.tingkat.map((t, i) => (
                <tr key={t.nama}>
                  <td className="pr-4 py-1">
                    <ChipBadge nama={t.nama} warna={t.warna} kecil />
                  </td>
                  {KELOMPOK.map((g) => (
                    <td key={g} className="text-right px-3 py-1 tabular-nums text-slate-500" title={`Skor ${labelRentang(p.batas[g], i)}`}>
                      ≥ {formatAngka(p.batas[g][i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Rekap */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {rekap.badge.map((r) => {
          const key = `badge:${r.nama.toLowerCase()}`;
          return (
            <button
              key={r.nama}
              onClick={() => setFilter(filter === key ? "" : key)}
              className={`text-left rounded-2xl border p-3 bg-white dark:bg-slate-800 transition ${
                filter === key ? "border-brand-400 ring-4 ring-brand-500/10" : "border-slate-100 dark:border-slate-700"
              }`}
            >
              <ChipBadge nama={r.nama} warna={r.warna} kecil />
              <p className="text-2xl font-extrabold mt-2 text-slate-900 dark:text-white">{r.jumlah}</p>
            </button>
          );
        })}
        {(["belum_lengkap", "belum_dinilai"] as const).map((s) => {
          const key = `status:${s}`;
          return (
            <button
              key={s}
              onClick={() => setFilter(filter === key ? "" : key)}
              className={`text-left rounded-2xl border p-3 bg-white dark:bg-slate-800 transition ${
                filter === key ? "border-brand-400 ring-4 ring-brand-500/10" : "border-slate-100 dark:border-slate-700"
              }`}
            >
              <span className="text-[11px] font-extrabold text-slate-500 uppercase">{STATUS_LABEL[s]}</span>
              <p className="text-2xl font-extrabold mt-1.5 text-slate-900 dark:text-white">{rekap.status[s]}</p>
            </button>
          );
        })}
      </section>

      {/* Tabel */}
      <section className="rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row gap-2 border-b border-slate-100 dark:border-slate-700">
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari nama / ID karyawan / jabatan"
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm flex-1"
          />
          <select
            value={org}
            onChange={(e) => setOrg(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="">Semua organisasi</option>
            {daftarOrg.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <select
            value={kelompok}
            onChange={(e) => setKelompok(e.target.value as Kelompok | "")}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="">Semua pangkat</option>
            {KELOMPOK.map((g) => (
              <option key={g} value={g}>
                {g === "Lainnya" ? "Pangkat lain / kosong" : KELOMPOK_LABEL[g]}
              </option>
            ))}
          </select>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="">Semua status</option>
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <option key={s} value={`status:${s}`}>
                {STATUS_LABEL[s]} ({rekap.status[s]})
              </option>
            ))}
            {diubah.length > 0 && <option value="diubah">Belum disimpan ({diubah.length})</option>}
            {filter.startsWith("badge:") && <option value={filter}>Badge terpilih</option>}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-extrabold">Karyawan</th>
                <th className="text-left px-2 py-3 font-extrabold whitespace-nowrap">
                  Bobot
                  <span className="block normal-case tracking-normal font-semibold text-slate-400">K / M / P (%)</span>
                </th>
                {KOMPONEN.map((k) => (
                  <th key={k} className="text-left px-2 py-3 font-extrabold whitespace-nowrap">
                    {KOMPONEN_LABEL[k]}
                    <span className="block normal-case tracking-normal font-semibold text-slate-400">maks {formatAngka(p.maks[k])}</span>
                  </th>
                ))}
                <th className="text-right px-3 py-3 font-extrabold">Skor</th>
                <th className="text-left px-3 py-3 font-extrabold">Badge</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {tampil.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Tidak ada karyawan yang cocok.
                  </td>
                </tr>
              )}
              {tampil.map((b) => {
                const edit = edits[b.id];
                const ubah = berubah(b, edit);
                const v = nilaiTampil(b, edit);
                const skema = skemaBaris(b, p);
                const salah = KOMPONEN.some((k) => cekNilai(KOMPONEN_LABEL[k], v[k]));
                const skor = ubah ? (salah ? null : hitungSkor(v, p.maks, skema.bobot)) : b.skor;
                const tingkat = ubah && skor !== null ? tentukanTingkat(skor, p, skema.kelompok) : null;
                const status = statusBaris(b);
                return (
                  <tr key={b.id} className={ubah ? "bg-amber-50/60 dark:bg-amber-500/5" : ""}>
                    <td className="px-4 py-2.5 min-w-[220px]">
                      <p className="font-bold text-slate-800 dark:text-slate-100">
                        {b.nama}
                        {b.nonAktif && (
                          <span className="ml-1.5 text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-500/10 px-1.5 py-0.5 rounded">
                            Non-Aktif
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-400">
                        {[b.idKaryawan, b.gelar].filter(Boolean).join(" · ") || "-"}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      <p
                        className="font-bold tabular-nums text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        title={KOMPONEN.map((k) => `${KOMPONEN_LABEL[k]} ${formatAngka(skema.bobot[k])}%`).join(" · ")}
                      >
                        {teksBobot(skema.bobot)}
                        {b.skema && (
                          <span className="material-symbols-outlined text-[13px] text-slate-400" title="Bobot sudah dikunci untuk bulan ini">
                            lock
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">{teksSumberBobot(skema)}</p>
                    </td>
                    {KOMPONEN.map((k) => {
                      const pesan = cekNilai(KOMPONEN_LABEL[k], v[k]);
                      const lebih = !pesan && diAtasMaks(v[k], p.maks[k]);
                      const opsional = !wajibDiisi(skema.bobot, k);
                      return (
                        <td key={k} className="px-2 py-2.5">
                          <input
                            inputMode="decimal"
                            value={edit?.[k] ?? teksNilai(b.nilai[k])}
                            onChange={(e) => ubahSel(b.id, k, e.target.value)}
                            title={
                              pesan ??
                              (lebih
                                ? `Di atas Nilai Maks ${formatAngka(p.maks[k])} (pencapaian > 100%)`
                                : opsional
                                  ? "Bobot 0%: tidak wajib diisi"
                                  : undefined)
                            }
                            placeholder={opsional ? "opsional" : "-"}
                            className={`w-20 h-9 px-2 rounded-lg border text-sm text-right bg-white dark:bg-slate-900 outline-none focus:ring-4 focus:ring-brand-500/10 ${
                              pesan
                                ? "border-rose-400 text-rose-600"
                                : lebih
                                  ? "border-amber-400 text-amber-700 dark:text-amber-300 font-bold"
                                  : "border-slate-200 dark:border-slate-700"
                            }`}
                          />
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-right font-extrabold tabular-nums">{formatSkor(skor)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {ubah ? (
                        tingkat ? (
                          <ChipBadge nama={tingkat.nama} warna={tingkat.warna} kecil />
                        ) : (
                          <span className="text-xs text-slate-400">{salah ? "Nilai tidak sah" : "Belum lengkap"}</span>
                        )
                      ) : b.badge ? (
                        <span className="inline-flex items-center gap-1.5">
                          <ChipBadge nama={b.badge} warna={b.warna} kecil />
                          {status === "badge_lama" && <span className="text-[10px] text-slate-400">lama</span>}
                          {b.notif && (
                            <span className="material-symbols-outlined text-[14px] text-emerald-500" title="Notifikasi sudah dikirim">
                              notifications
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">{STATUS_LABEL[status]}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                        title="Rincian & isi nilai"
                        onClick={() => setModal({ jenis: "nilai", id: b.id })}
                      >
                        <span className="material-symbols-outlined text-[18px]">edit_note</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 text-xs text-slate-400 border-t border-slate-100 dark:border-slate-700">
          {tampil.length} dari {data.baris.length} karyawan. Kosongkan sel untuk menghapus nilai. Angka desimal boleh memakai koma. Bobot
          dikunci (ikon gembok) saat nilai karyawan pertama kali disimpan; komponen berbobot 0% tidak wajib diisi. Nilai boleh melebihi
          Nilai Maks (ditandai kuning), sehingga skor bisa lebih dari 100.
        </div>
      </section>

      {/* Bar simpan */}
      {diubah.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-slate-900 text-white shadow-2xl px-4 py-3 flex items-center gap-3">
          <span className="material-symbols-outlined text-amber-300">edit</span>
          <span className="text-sm flex-1">
            <b>{diubah.length}</b> karyawan belum disimpan{adaSalah ? " · ada nilai tidak sah" : ""}
          </span>
          <button className="h-9 px-3 rounded-xl text-xs font-bold text-slate-300 hover:text-white" onClick={() => setEdits({})} disabled={busy !== null}>
            Batalkan
          </button>
          <button className={btnPrimary} onClick={simpanSemua} disabled={busy !== null}>
            {busy === "simpan" ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      )}

      {modal?.jenis === "nilai" && barisModal && (
        <ModalNilai
          baris={barisModal}
          edit={edits[barisModal.id]}
          pengaturan={p}
          skema={skemaBaris(barisModal, p)}
          periode={data.periode}
          onClose={() => setModal(null)}
          onSaved={() => {
            setEdits((e) => {
              const next = { ...e };
              delete next[barisModal.id];
              return next;
            });
            setModal(null);
            router.refresh();
          }}
        />
      )}
      {modal?.jenis === "import" && (
        <ModalImport
          periode={data.periode}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
      {modal?.jenis === "hitung" && (
        <ModalHitungUlang
          periode={data.periode}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
