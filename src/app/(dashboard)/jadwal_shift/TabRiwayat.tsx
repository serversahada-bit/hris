"use client";

import { useState } from "react";
import { LABEL_SUMBER, labelTanggal } from "@/lib/jadwalShift";
import type { DataJadwalShift } from "./tipe";
import { Kosong, inputBase, kartu } from "./ui";

export default function TabRiwayat({ data }: { data: DataJadwalShift }) {
  const [cari, setCari] = useState("");
  const [sumber, setSumber] = useState("");
  const q = cari.trim().toLowerCase();
  const tampil = data.riwayat.filter(
    (r) => (!sumber || r.sumber === sumber) && (!q || `${r.nama} ${r.alasan} ${r.adminNama} ${r.sebelum} ${r.sesudah}`.toLowerCase().includes(q))
  );

  return (
    <div className={`${kartu} overflow-hidden`}>
      <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div>
          <h2 className="font-extrabold text-slate-900 dark:text-white">Riwayat perubahan jadwal</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">500 perubahan terakhir, terbaru di atas.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={sumber} onChange={(e) => setSumber(e.target.value)} className={`${inputBase} w-auto`}>
            <option value="">Semua sumber</option>
            {Object.entries(LABEL_SUMBER).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari karyawan / alasan / admin..." className={`${inputBase} w-64`} />
        </div>
      </div>
      {tampil.length === 0 ? (
        <Kosong ikon="history" judul="Belum ada riwayat" teks={data.riwayat.length ? "Tidak ada yang cocok dengan filter." : "Perubahan jadwal akan tercatat di sini."} />
      ) : (
        <div className="overflow-x-auto max-h-[70vh]">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0">
              <tr>
                <th className="text-left px-4 py-2">Waktu</th>
                <th className="text-left px-4 py-2">Karyawan</th>
                <th className="text-left px-4 py-2">Tanggal Jadwal</th>
                <th className="text-left px-4 py-2">Perubahan</th>
                <th className="text-left px-4 py-2">Alasan</th>
                <th className="text-left px-4 py-2">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {tampil.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap text-xs text-slate-500 tabular-nums">{r.waktu}</td>
                  <td className="px-4 py-2 font-bold">{r.nama}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{r.tanggal ? labelTanggal(r.tanggal) : <span className="text-slate-400">Shift Utama</span>}</td>
                  <td className="px-4 py-2 text-xs">
                    <span className="text-slate-400">{r.sebelum}</span> → <b>{r.sesudah}</b>
                    {r.hitungUlang && <p className="mt-1 text-amber-700 dark:text-amber-300 font-bold">{r.hitungUlang}</p>}
                  </td>
                  <td className="px-4 py-2 text-xs">
                    <span className="inline-block mb-0.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-[10px] font-bold text-slate-500">
                      {LABEL_SUMBER[r.sumber] ?? r.sumber}
                    </span>
                    {r.alasan && <p className="text-slate-600 dark:text-slate-300">{r.alasan}</p>}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500">{r.adminNama || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
