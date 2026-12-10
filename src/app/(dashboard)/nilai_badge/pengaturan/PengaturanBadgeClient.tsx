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
  MAKS_TINGKAT,
  PANJANG_NAMA_BADGE,
  WARNA_BADGE,
  WARNA_KEYS,
  bulat2,
  formatAngka,
  formatSkor,
  hitungSkor,
  kelompokDariPangkat,
  labelPeriode,
  parseAngka,
  skemaKaryawan,
  teksBobot,
  teksSumberBobot,
  tentukanTingkat,
  validasiPengaturan,
  type Bobot,
  type Kelompok,
  type KomponenKey,
  type NilaiKomponen,
  type PengaturanBadge,
  type WarnaKey,
} from "@/lib/badgeKpi";
import { PANGKAT_LIST, type Pangkat } from "@/lib/pangkat";
import type { KaryawanRingkas } from "@/lib/badgeKpiDb";
import { simpanPengaturanBadge } from "@/app/actions/nilaiBadge";
import { ChipBadge, btnGhost, btnPrimary, inputBase } from "../ui";

type BobotTeks = Record<KomponenKey, string>;
type BarisTingkat = { kunci: number; nama: string; warna: WarnaKey; batas: Record<Kelompok, string> };
type BarisOrg = { organisasi: string; sel: Partial<Record<Pangkat, BobotTeks>> };

let kunciBerikut = 1;

const keTeks = (b: Bobot): BobotTeks => ({ kinerja: String(b.kinerja), marketing: String(b.marketing), perilaku: String(b.perilaku) });
const totalTeks = (b: BobotTeks) => bulat2(KOMPONEN.reduce((s, k) => s + (parseAngka(b[k]) || 0), 0));
const kunciOrg = (s: string) => s.trim().toLowerCase();
const inputKecil =
  "w-12 h-8 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right outline-none focus:ring-2 focus:ring-brand-500/20";

export default function PengaturanBadgeClient({
  pengaturan,
  terkunci,
  karyawan,
  organisasiMaster,
  gagal,
}: {
  pengaturan: PengaturanBadge;
  terkunci: string[];
  karyawan: KaryawanRingkas[];
  organisasiMaster: string[];
  gagal: boolean;
}) {
  const router = useRouter();
  const { showAlert } = useAlert();

  const [maks, setMaks] = useState<BobotTeks>(() => keTeks(pengaturan.maks));
  const [tingkat, setTingkat] = useState<BarisTingkat[]>(() =>
    pengaturan.tingkat.map((t, i) => ({
      kunci: kunciBerikut++,
      nama: t.nama,
      warna: t.warna,
      batas: Object.fromEntries(KELOMPOK.map((g) => [g, String(pengaturan.batas[g][i])])) as Record<Kelompok, string>,
    }))
  );
  const [bobot, setBobot] = useState<Record<Kelompok, BobotTeks>>(
    () => Object.fromEntries(KELOMPOK.map((g) => [g, keTeks(pengaturan.bobot[g])])) as Record<Kelompok, BobotTeks>
  );
  // Baris organisasi: dari Master Data, yang sudah punya bobot khusus, dan yang dipakai karyawan aktif.
  const [orgs, setOrgs] = useState<BarisOrg[]>(() => {
    const map = new Map<string, BarisOrg>();
    for (const o of pengaturan.bobotOrganisasi) {
      const sel: BarisOrg["sel"] = {};
      for (const pk of PANGKAT_LIST) if (o.bobot[pk]) sel[pk] = keTeks(o.bobot[pk]!);
      map.set(kunciOrg(o.organisasi), { organisasi: o.organisasi, sel });
    }
    for (const nama of [...organisasiMaster, ...karyawan.map((k) => k.organisasi)]) {
      if (nama.trim() && !map.has(kunciOrg(nama))) map.set(kunciOrg(nama), { organisasi: nama.trim(), sel: {} });
    }
    return [...map.values()].sort((a, b) => a.organisasi.localeCompare(b.organisasi, "id"));
  });
  const [contoh, setContoh] = useState<{ organisasi: string; pangkat: string } & Record<KomponenKey, string>>({
    organisasi: "",
    pangkat: "Staff",
    kinerja: "",
    marketing: "",
    perilaku: "",
  });
  const [busy, setBusy] = useState(false);

  const masterSet = useMemo(() => new Set(organisasiMaster.map(kunciOrg)), [organisasiMaster]);
  const terakhir = tingkat.length - 1;

  const input = {
    maks,
    tingkat: tingkat.map(({ nama, warna }) => ({ nama, warna })),
    batas: Object.fromEntries(KELOMPOK.map((g) => [g, tingkat.map((t, i) => (i === terakhir ? "0" : t.batas[g]))])),
    bobot,
    bobotOrganisasi: orgs.filter((o) => Object.keys(o.sel).length > 0).map((o) => ({ organisasi: o.organisasi, bobot: o.sel })),
  };
  const hasil = validasiPengaturan(input);
  const valid = "pengaturan" in hasil ? hasil.pengaturan : null;

  // Jumlah karyawan aktif per sel (organisasi × kelompok pangkat).
  const jumlah = useMemo(() => {
    const map = new Map<string, number>();
    for (const k of karyawan) {
      const key = `${kunciOrg(k.organisasi)}|${kelompokDariPangkat(k.pangkat)}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [karyawan]);
  const jumlahSel = (org: string, g: Kelompok) => jumlah.get(`${kunciOrg(org)}|${g}`) ?? 0;
  const jumlahCadangan = (g: Kelompok) =>
    karyawan.filter((k) => {
      if (kelompokDariPangkat(k.pangkat) !== g) return false;
      if (g === "Lainnya") return true;
      const o = orgs.find((x) => kunciOrg(x.organisasi) === kunciOrg(k.organisasi));
      return !o?.sel[g as Pangkat];
    }).length;
  const pangkatLain = karyawan.filter((k) => kelompokDariPangkat(k.pangkat) === "Lainnya");

  // Simulasi
  const nilaiContoh = Object.fromEntries(KOMPONEN.map((k) => [k, parseAngka(contoh[k])])) as NilaiKomponen;
  const skemaContoh = valid ? skemaKaryawan(valid, contoh.pangkat, contoh.organisasi) : null;
  const contohSah =
    valid &&
    KOMPONEN.every((k) => {
      const v = nilaiContoh[k];
      return v === null || (!Number.isNaN(v) && v >= 0);
    });
  const skorContoh = contohSah && skemaContoh ? hitungSkor(nilaiContoh, valid!.maks, skemaContoh.bobot) : null;
  const tingkatContoh = skorContoh !== null && skemaContoh ? tentukanTingkat(skorContoh, valid!, skemaContoh.kelompok) : null;

  const ubahTingkat = (kunci: number, data: Partial<BarisTingkat>) =>
    setTingkat((list) => list.map((t) => (t.kunci === kunci ? { ...t, ...data } : t)));
  const ubahBatas = (kunci: number, g: Kelompok, value: string) =>
    setTingkat((list) => list.map((t) => (t.kunci === kunci ? { ...t, batas: { ...t.batas, [g]: value } } : t)));
  const geserTingkat = (index: number, arah: -1 | 1) =>
    setTingkat((list) => {
      const j = index + arah;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  const tambahTingkat = () =>
    setTingkat((list) => {
      const baru: BarisTingkat = {
        kunci: kunciBerikut++,
        nama: "",
        warna: "biru",
        batas: Object.fromEntries(KELOMPOK.map((g) => [g, ""])) as Record<Kelompok, string>,
      };
      return [...list.slice(0, -1), baru, ...list.slice(-1)];
    });
  const salinBatas = (dari: Kelompok) =>
    setTingkat((list) => list.map((t) => ({ ...t, batas: Object.fromEntries(KELOMPOK.map((g) => [g, t.batas[dari]])) as Record<Kelompok, string> })));

  const ubahBobotCadangan = (g: Kelompok, k: KomponenKey, value: string) => setBobot((s) => ({ ...s, [g]: { ...s[g], [k]: value } }));
  const ubahSelOrg = (org: string, pk: Pangkat, nilai: BobotTeks | null) =>
    setOrgs((list) =>
      list.map((o) => {
        if (o.organisasi !== org) return o;
        const sel = { ...o.sel };
        if (nilai) sel[pk] = nilai;
        else delete sel[pk];
        return { ...o, sel };
      })
    );

  const simpan = async () => {
    if (!valid) return;
    if (
      terkunci.length > 0 &&
      !confirm("Simpan pengaturan? Bulan yang sudah terkunci tidak ikut berubah sampai dihitung ulang di menu Nilai Badge.")
    )
      return;
    setBusy(true);
    const res = await simpanPengaturanBadge(input);
    setBusy(false);
    if (res.error) {
      showAlert(res.error, "error");
      return;
    }
    showAlert(res.message ?? "Pengaturan disimpan.", "success");
    router.refresh();
  };

  const kartu = "rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm p-5 sm:p-6";

  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200 pb-10">
      <div>
        <Link href="/nilai_badge" className="text-xs font-bold text-brand-600 hover:underline inline-flex items-center gap-1">
          <span className="material-symbols-outlined text-[16px]">arrow_back</span> Nilai Badge
        </Link>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-2">Pengaturan Badge</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-3xl">
          Skor = jumlah (nilai ÷ nilai maksimum × bobot) dari ketiga komponen. Total bobot selalu 100%, jadi
          nilai tepat di Nilai Maks = skor 100; nilai boleh melebihi Nilai Maks sehingga skor bisa lebih dari 100. Bobot berbeda per Organisasi &amp; Pangkat,
          skor minimal badge berbeda per Pangkat. Pengaturan berlaku untuk bulan yang belum punya nilai; bulan yang sudah terkunci memakai
          pengaturannya sendiri sampai dihitung ulang.
        </p>
      </div>

      {gagal && <div className="rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 p-4 text-sm">Data gagal dimuat. Muat ulang halaman.</div>}

      {/* Nilai maksimum */}
      <section className={kartu}>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Nilai Maksimum</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Sama untuk semua karyawan. Nilai = Nilai Maks berarti 100% dari bobot komponen itu; nilai boleh diisi lebih dari Nilai Maks.
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          {KOMPONEN.map((k) => (
            <label key={k} className="text-xs font-bold text-slate-500">
              {KOMPONEN_LABEL[k]}
              <input
                inputMode="decimal"
                className={`${inputBase} w-32 mt-1`}
                value={maks[k]}
                onChange={(e) => setMaks((s) => ({ ...s, [k]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </section>

      {/* Bobot */}
      <section className={kartu}>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Bobot per Organisasi &amp; Pangkat</h2>
        <p className="text-xs text-slate-500 mt-0.5 max-w-3xl">
          Isi bobot Kinerja / Marketing / Perilaku (%) dengan total 100%. Baris <b>Semua Organisasi</b> adalah bobot cadangan; sel organisasi yang
          tidak diatur ikut cadangan. Kolom <b>Lainnya</b> untuk karyawan yang pangkatnya kosong atau di luar daftar. Bobot 0% = komponen itu tidak
          wajib diisi.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="text-sm min-w-full">
            <thead className="text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="text-left font-extrabold py-2 pr-3">Organisasi</th>
                {KELOMPOK.map((g) => (
                  <th key={g} className="text-left font-extrabold py-2 px-2 whitespace-nowrap">
                    {KELOMPOK_LABEL[g]}
                    <span className="block normal-case tracking-normal font-semibold text-slate-400">K / M / P</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              <tr className="bg-slate-50/70 dark:bg-slate-900/30">
                <td className="py-3 pr-3 align-top">
                  <p className="font-extrabold">Semua Organisasi</p>
                  <p className="text-[11px] text-slate-400">Cadangan</p>
                </td>
                {KELOMPOK.map((g) => (
                  <td key={g} className="py-3 px-2 align-top">
                    <SelBobot nilai={bobot[g]} onChange={(k, v) => ubahBobotCadangan(g, k, v)} />
                    <p className="text-[10px] text-slate-400 mt-1">{jumlahCadangan(g)} karyawan</p>
                  </td>
                ))}
              </tr>
              {orgs.map((o) => (
                <tr key={o.organisasi}>
                  <td className="py-3 pr-3 align-top">
                    <p className="font-bold">{o.organisasi}</p>
                    {!masterSet.has(kunciOrg(o.organisasi)) && <p className="text-[10px] text-amber-600">Tidak ada di Master Data</p>}
                  </td>
                  {PANGKAT_LIST.map((pk) => {
                    const sel = o.sel[pk];
                    const n = jumlahSel(o.organisasi, pk);
                    return (
                      <td key={pk} className="py-3 px-2 align-top">
                        {sel ? (
                          <div className="flex items-start gap-1">
                            <SelBobot nilai={sel} onChange={(k, v) => ubahSelOrg(o.organisasi, pk, { ...sel, [k]: v })} />
                            <button
                              className="h-8 w-6 text-slate-400 hover:text-rose-600"
                              title="Kembali ikut cadangan"
                              onClick={() => ubahSelOrg(o.organisasi, pk, null)}
                            >
                              <span className="material-symbols-outlined text-[16px]">close</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            className="h-8 px-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-600 text-[11px] text-slate-400 hover:text-brand-600 hover:border-brand-300 whitespace-nowrap"
                            title="Atur bobot khusus"
                            onClick={() => ubahSelOrg(o.organisasi, pk, { ...bobot[pk] })}
                          >
                            Ikut cadangan · {teksBobotTeks(bobot[pk])}
                          </button>
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">{n} karyawan</p>
                      </td>
                    );
                  })}
                  <td className="py-3 px-2 align-top text-[11px] text-slate-400">Ikut cadangan</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pangkatLain.length > 0 && (
          <p className="mt-4 text-xs rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 px-3 py-2">
            {pangkatLain.length} karyawan aktif pangkatnya kosong / di luar daftar, sehingga memakai kolom <b>Lainnya</b>:{" "}
            {pangkatLain
              .slice(0, 15)
              .map((k) => `${k.nama}${k.pangkat ? ` (${k.pangkat})` : ""}`)
              .join(", ")}
            {pangkatLain.length > 15 ? `, dan ${pangkatLain.length - 15} lainnya` : ""}. Rapikan pangkatnya di data karyawan kalau perlu.
          </p>
        )}
      </section>

      {/* Badge */}
      <section className={kartu}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Badge &amp; Skor Minimal per Pangkat</h2>
            <p className="text-xs text-slate-500 mt-0.5 max-w-3xl">
              Nama &amp; warna badge sama untuk semua pangkat; skor minimalnya boleh berbeda dan boleh lebih dari 100 (mis. Platinum ≥ 110
              untuk pencapaian di atas target). Urutkan dari badge tertinggi. Badge paling bawah selalu mulai dari 0, sehingga setiap skor pasti
              mendapat badge.
            </p>
          </div>
          <select
            className={`${inputBase} !w-auto`}
            value=""
            onChange={(e) => {
              if (e.target.value) salinBatas(e.target.value as Kelompok);
            }}
          >
            <option value="">Samakan semua pangkat dengan…</option>
            {KELOMPOK.map((g) => (
              <option key={g} value={g}>
                {KELOMPOK_LABEL[g]}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="text-sm min-w-full">
            <thead className="text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="text-left font-extrabold py-2 pr-2">Nama badge</th>
                <th className="text-left font-extrabold py-2 px-2">Warna</th>
                {KELOMPOK.map((g) => (
                  <th key={g} className="text-left font-extrabold py-2 px-2 whitespace-nowrap">
                    {KELOMPOK_LABEL[g]} (≥)
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {tingkat.map((t, i) => (
                <tr key={t.kunci}>
                  <td className="py-1.5 pr-2">
                    <input
                      className={`${inputBase} min-w-[150px]`}
                      value={t.nama}
                      maxLength={PANJANG_NAMA_BADGE}
                      onChange={(e) => ubahTingkat(t.kunci, { nama: e.target.value })}
                      placeholder="mis. Gold"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex items-center gap-2">
                      <select
                        className={`${inputBase} !w-28`}
                        value={t.warna}
                        onChange={(e) => ubahTingkat(t.kunci, { warna: e.target.value as WarnaKey })}
                      >
                        {WARNA_KEYS.map((w) => (
                          <option key={w} value={w}>
                            {WARNA_BADGE[w].label}
                          </option>
                        ))}
                      </select>
                      <ChipBadge nama={t.nama || "Badge"} warna={t.warna} kecil />
                    </div>
                  </td>
                  {KELOMPOK.map((g) => (
                    <td key={g} className="py-1.5 px-2">
                      {i === terakhir ? (
                        <span className="inline-block w-20 px-3 text-slate-400 tabular-nums">0</span>
                      ) : (
                        <input
                          inputMode="decimal"
                          className={`${inputBase} !w-20`}
                          value={t.batas[g]}
                          onChange={(e) => ubahBatas(t.kunci, g, e.target.value)}
                        />
                      )}
                    </td>
                  ))}
                  <td className="py-1.5 pl-2 whitespace-nowrap">
                    <button className="h-8 w-7 text-slate-400 hover:text-slate-700 disabled:opacity-30" title="Naikkan" disabled={i === 0} onClick={() => geserTingkat(i, -1)}>
                      <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
                    </button>
                    <button
                      className="h-8 w-7 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      title="Turunkan"
                      disabled={i === terakhir}
                      onClick={() => geserTingkat(i, 1)}
                    >
                      <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                    </button>
                    <button
                      className="h-8 w-7 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                      title="Hapus badge"
                      disabled={tingkat.length <= 1}
                      onClick={() => setTingkat((list) => list.filter((x) => x.kunci !== t.kunci))}
                    >
                      <span className="material-symbols-outlined text-[18px]">delete</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className={`${btnGhost} mt-3`} disabled={tingkat.length >= MAKS_TINGKAT} onClick={tambahTingkat}>
          <span className="material-symbols-outlined text-[18px]">add</span> Tambah badge
        </button>
      </section>

      {/* Simulasi */}
      <section className={kartu}>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Coba Hitung</h2>
        <p className="text-xs text-slate-500 mt-0.5">Simulasi dengan pengaturan di atas (belum disimpan pun bisa). Tidak menyimpan apa pun.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-xs font-bold text-slate-500">
            Organisasi
            <select
              className={`${inputBase} w-44 mt-1`}
              value={contoh.organisasi}
              onChange={(e) => setContoh((s) => ({ ...s, organisasi: e.target.value }))}
            >
              <option value="">(lainnya)</option>
              {orgs.map((o) => (
                <option key={o.organisasi} value={o.organisasi}>
                  {o.organisasi}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            Pangkat
            <select className={`${inputBase} w-36 mt-1`} value={contoh.pangkat} onChange={(e) => setContoh((s) => ({ ...s, pangkat: e.target.value }))}>
              {PANGKAT_LIST.map((pk) => (
                <option key={pk} value={pk}>
                  {pk}
                </option>
              ))}
              <option value="">Lainnya</option>
            </select>
          </label>
          {KOMPONEN.map((k) => (
            <label key={k} className="text-xs font-bold text-slate-500">
              {KOMPONEN_LABEL[k]}
              <input
                inputMode="decimal"
                className={`${inputBase} w-24 mt-1`}
                value={contoh[k]}
                onChange={(e) => setContoh((s) => ({ ...s, [k]: e.target.value }))}
                placeholder={valid ? `maks ${formatAngka(valid.maks[k])}` : ""}
              />
            </label>
          ))}
          <div className="flex items-center gap-3 h-10">
            <span className="text-sm">
              Skor <b className="tabular-nums">{formatSkor(skorContoh)}</b>
            </span>
            {tingkatContoh && <ChipBadge nama={tingkatContoh.nama} warna={tingkatContoh.warna} />}
          </div>
        </div>
        {skemaContoh && (
          <p className="text-xs text-slate-500 mt-3">
            Bobot dipakai: <b>{teksBobot(skemaContoh.bobot)}</b> ({teksSumberBobot(skemaContoh)}).
          </p>
        )}
      </section>

      {terkunci.length > 0 && <p className="text-xs text-slate-500">Bulan yang sudah terkunci: {terkunci.map(labelPeriode).join(", ")}.</p>}

      <div className="sticky bottom-4 z-10 flex items-center gap-3 flex-wrap rounded-2xl bg-white/90 dark:bg-slate-800/90 backdrop-blur border border-slate-100 dark:border-slate-700 shadow-lg px-4 py-3">
        <button className={btnPrimary} onClick={simpan} disabled={busy || !valid}>
          {busy ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
        {"error" in hasil ? (
          <span className="text-sm text-rose-600">{hasil.error}</span>
        ) : (
          <span className="text-xs text-slate-400">Pengaturan sah. Belum tersimpan sampai tombol Simpan ditekan.</span>
        )}
      </div>
    </div>
  );
}

function teksBobotTeks(b: BobotTeks) {
  return KOMPONEN.map((k) => b[k] || "?").join("/");
}

/** Tiga isian bobot (K / M / P) + total; merah kalau total bukan 100. */
function SelBobot({ nilai, onChange }: { nilai: BobotTeks; onChange: (k: KomponenKey, value: string) => void }) {
  const total = totalTeks(nilai);
  return (
    <div>
      <div className="flex gap-1">
        {KOMPONEN.map((k) => (
          <input
            key={k}
            inputMode="decimal"
            className={inputKecil}
            value={nilai[k]}
            title={KOMPONEN_LABEL[k]}
            aria-label={KOMPONEN_LABEL[k]}
            onChange={(e) => onChange(k, e.target.value)}
          />
        ))}
      </div>
      <p className={`text-[10px] font-bold mt-0.5 ${total === 100 ? "text-emerald-600" : "text-rose-600"}`}>Total {formatAngka(total)}%</p>
    </div>
  );
}
