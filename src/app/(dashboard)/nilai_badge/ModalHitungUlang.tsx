"use client";

import { useEffect, useState } from "react";
import { useAlert } from "@/components/AlertProvider";
import { formatSkor, labelPeriode } from "@/lib/badgeKpi";
import { hitungUlangBadge, pratinjauHitungUlangBadge, type HasilPratinjauHitungUlang } from "@/app/actions/nilaiBadge";
import { Modal, btnGhost, btnPrimary } from "./ui";

/** Pratinjau dulu siapa saja yang badge/skornya berubah, baru diterapkan. */
export default function ModalHitungUlang({ periode, onClose, onSaved }: { periode: string; onClose: () => void; onSaved: () => void }) {
  const { showAlert } = useAlert();
  const [pratinjau, setPratinjau] = useState<HasilPratinjauHitungUlang | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let batal = false;
    pratinjauHitungUlangBadge(periode).then((res) => {
      if (!batal) setPratinjau(res);
    });
    return () => {
      batal = true;
    };
  }, [periode]);

  const terapkan = async () => {
    setBusy(true);
    const res = await hitungUlangBadge(periode);
    setBusy(false);
    if (res.error) {
      showAlert(res.error, "error");
      return;
    }
    showAlert(res.message ?? "Dihitung ulang.", "success");
    onSaved();
  };

  const perubahan = pratinjau?.perubahan ?? [];

  return (
    <Modal judul={`Hitung Ulang ${labelPeriode(periode)}`} subjudul="Terapkan Pengaturan Badge saat ini serta pangkat & organisasi terbaru karyawan ke bulan ini." onClose={onClose} lebar="max-w-2xl">
      <div className="p-6 space-y-4">
        {!pratinjau ? (
          <p className="text-sm text-slate-500">Menghitung pratinjau...</p>
        ) : pratinjau.error ? (
          <p className="text-sm rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3 py-2">{pratinjau.error}</p>
        ) : (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {pratinjau.pengaturanSama
                ? "Pengaturan bulan ini sudah sama dengan pengaturan saat ini. "
                : "Pengaturan bulan ini akan diganti dengan pengaturan saat ini. "}
              Bobot tiap karyawan dikunci ulang sesuai Organisasi &amp; Pangkatnya sekarang. Dari <b>{pratinjau.dinilai}</b> karyawan yang punya
              nilai, <b>{perubahan.length}</b> akan berubah bobot, skor, atau badgenya. Badge lama dari Excel (tanpa nilai) tidak ikut berubah.
            </p>
            {perubahan.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-700 max-h-[45vh]">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2 font-extrabold">Karyawan</th>
                      <th className="text-left px-3 py-2 font-extrabold">Sebelum</th>
                      <th className="text-left px-3 py-2 font-extrabold">Sesudah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {perubahan.map((r, i) => (
                      <tr key={i} className="align-top">
                        <td className="px-3 py-2 font-bold">{r.nama}</td>
                        <td className="px-3 py-2 text-slate-500">
                          {r.dari.badge ?? "Belum lengkap"} · {formatSkor(r.dari.skor)}
                          <span className="block text-[11px] text-slate-400">Bobot {r.dari.bobot ?? "-"}</span>
                        </td>
                        <td className="px-3 py-2">
                          <span className={r.dari.badge !== r.ke.badge ? "font-extrabold text-brand-700 dark:text-brand-300" : ""}>
                            {r.ke.badge ?? "Belum lengkap"} · {formatSkor(r.ke.skor)}
                          </span>
                          <span className={`block text-[11px] ${r.dari.bobot !== r.ke.bobot ? "font-bold text-amber-700 dark:text-amber-300" : "text-slate-400"}`}>
                            Bobot {r.ke.bobot}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose}>
            Batal
          </button>
          <button className={btnPrimary} onClick={terapkan} disabled={busy || !pratinjau || Boolean(pratinjau.error)}>
            {busy ? "Menghitung..." : "Hitung ulang sekarang"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
