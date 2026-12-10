"use client";

import { useState } from "react";
import { useAlert } from "@/components/AlertProvider";
import {
  KOMPONEN,
  KOMPONEN_LABEL,
  bulat2,
  cekNilai,
  diAtasMaks,
  formatAngka,
  formatSkor,
  hitungSkor,
  kontribusi,
  labelPeriode,
  parseAngka,
  teksSumberBobot,
  tentukanTingkat,
  wajibDiisi,
  type KomponenKey,
  type NilaiKomponen,
  type PengaturanBadge,
  type SkemaNilai,
} from "@/lib/badgeKpi";
import type { BarisNilai } from "@/lib/badgeKpiDb";
import { ChipBadge, Modal, btnGhost, btnPrimary, inputBase, simpanDenganKonfirmasi } from "./ui";

/** Form satu karyawan: isi ketiga nilai dan lihat rincian kontribusinya ke skor. */
export default function ModalNilai({
  baris,
  edit,
  pengaturan: p,
  skema,
  periode,
  onClose,
  onSaved,
}: {
  baris: BarisNilai;
  edit: Partial<Record<KomponenKey, string>> | undefined;
  pengaturan: PengaturanBadge;
  /** Bobot yang dipakai karyawan ini di bulan ini. */
  skema: SkemaNilai;
  periode: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showAlert } = useAlert();
  const [isi, setIsi] = useState<Record<KomponenKey, string>>(() => {
    const out = {} as Record<KomponenKey, string>;
    for (const k of KOMPONEN) out[k] = edit?.[k] ?? (baris.nilai[k] === null ? "" : String(baris.nilai[k]));
    return out;
  });
  const [busy, setBusy] = useState(false);

  const nilai = Object.fromEntries(KOMPONEN.map((k) => [k, parseAngka(isi[k])])) as NilaiKomponen;
  const pesan = Object.fromEntries(KOMPONEN.map((k) => [k, cekNilai(KOMPONEN_LABEL[k], nilai[k])])) as Record<
    KomponenKey,
    string | null
  >;
  const sah = KOMPONEN.every((k) => !pesan[k]);
  const skor = sah ? hitungSkor(nilai, p.maks, skema.bobot) : null;
  const tingkat = skor !== null ? tentukanTingkat(skor, p, skema.kelompok) : null;

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sah) return;
    setBusy(true);
    const res = await simpanDenganKonfirmasi({ periode, perubahan: [{ karyawanId: baris.id, nilai: isi }] });
    setBusy(false);
    if (!res) return;
    if (res.error) {
      showAlert(res.error, "error");
      return;
    }
    showAlert(res.message ?? "Nilai disimpan.", "success");
    onSaved();
  };

  return (
    <Modal
      judul={baris.nama}
      subjudul={
        <>
          {[baris.idKaryawan, baris.gelar].filter(Boolean).join(" · ")}
          {baris.idKaryawan || baris.gelar ? " · " : ""}
          Penilaian {labelPeriode(periode)}
        </>
      }
      onClose={onClose}
    >
      <form onSubmit={simpan} className="p-6 space-y-4">
        {baris.badge && baris.skor === null && (
          <p className="text-xs rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 px-3 py-2">
            Karyawan ini punya badge lama <b>{baris.badge}</b> dari Excel. Setelah nilainya lengkap, badge mengikuti hasil hitungan.
          </p>
        )}
        <p className="text-xs rounded-xl bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 px-3 py-2">
          Bobot mengikuti <b>{teksSumberBobot(skema)}</b>
          {baris.skema ? " (sudah dikunci untuk bulan ini)." : " (dikunci saat disimpan)."}
        </p>
        {KOMPONEN.map((k) => {
          const maks = p.maks[k];
          const bobot = skema.bobot[k];
          const opsional = !wajibDiisi(skema.bobot, k);
          const v = nilai[k];
          return (
            <div key={k}>
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500" htmlFor={`nilai-${k}`}>
                  {KOMPONEN_LABEL[k]}
                </label>
                <span className="text-[11px] text-slate-400">
                  maks {formatAngka(maks)} · bobot {formatAngka(bobot)}%{opsional ? " · tidak wajib" : ""}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id={`nilai-${k}`}
                  inputMode="decimal"
                  value={isi[k]}
                  onChange={(e) => setIsi((s) => ({ ...s, [k]: e.target.value }))}
                  placeholder={`maks ${formatAngka(maks)} = 100%`}
                  className={`${inputBase} ${pesan[k] ? "!border-rose-400" : ""}`}
                  autoFocus={k === "kinerja"}
                />
                <span className="w-28 shrink-0 text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                  {v !== null && !pesan[k] ? `+${formatSkor(kontribusi(v, maks, bobot))}` : "-"}
                </span>
              </div>
              {pesan[k] && <p className="text-xs text-rose-600 mt-1">{pesan[k]}</p>}
              {!pesan[k] && diAtasMaks(v, maks) && (
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                  Di atas Nilai Maks ({formatAngka(bulat2((v! / maks) * 100))}%). Boleh, pastikan bukan salah ketik.
                </p>
              )}
            </div>
          );
        })}

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/40 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Skor akhir</p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">{formatSkor(skor)}</p>
          </div>
          {tingkat ? (
            <ChipBadge nama={tingkat.nama} warna={tingkat.warna} />
          ) : (
            <span className="text-xs text-slate-400">{sah ? "Penilaian belum lengkap" : "Perbaiki nilai yang salah"}</span>
          )}
        </div>
        <p className="text-[11px] text-slate-400">
          Kontribusi = nilai ÷ nilai maksimum × bobot. Nilai boleh melebihi Nilai Maks, sehingga skor bisa lebih dari 100. Kosongkan semua nilai untuk menghapus penilaian bulan ini.
          {baris.notif ? " Notifikasi badge bulan ini sudah pernah dikirim ke karyawan ini." : ""}
        </p>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose}>
            Batal
          </button>
          <button type="submit" className={btnPrimary} disabled={busy || !sah}>
            {busy ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
