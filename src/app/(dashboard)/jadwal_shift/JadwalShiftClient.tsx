"use client";

import Link from "next/link";
import type { DataJadwalShift, TabJadwal } from "./tipe";
import TabKalender from "./TabKalender";
import TabSalinPola from "./TabSalinPola";
import TabImport from "./TabImport";
import TabDaftarShift from "./TabDaftarShift";
import TabShiftUtama from "./TabShiftUtama";
import TabRiwayat from "./TabRiwayat";

const TABS: { key: TabJadwal; label: string; ikon: string }[] = [
  { key: "kalender", label: "Kalender", ikon: "calendar_month" },
  { key: "salin", label: "Salin Pola", ikon: "content_copy" },
  { key: "import", label: "Import Excel", ikon: "upload_file" },
  { key: "shift", label: "Daftar Shift", ikon: "schedule" },
  { key: "utama", label: "Shift Utama", ikon: "event_repeat" },
  { key: "riwayat", label: "Riwayat", ikon: "history" },
];

export default function JadwalShiftClient({ data }: { data: DataJadwalShift }) {
  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200 pb-24">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Jadwal Shift</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-3xl">
          Jadwal tiap karyawan per tanggal. Tanggal yang tidak diatur khusus mengikuti Shift Utama (pola mingguan) karyawan itu. Aplikasi absen
          menentukan Terlambat dan Pulang Cepat dari jadwal tanggal tersebut.
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto bg-white dark:bg-slate-800 rounded-2xl p-1 border border-slate-100 dark:border-slate-700 shadow-sm w-full sm:w-fit">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/jadwal_shift?tab=${t.key}&bulan=${data.bulan}`}
            className={`px-4 h-10 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
              data.tab === t.key
                ? "bg-brand-600 text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-700"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{t.ikon}</span>
            {t.label}
          </Link>
        ))}
      </div>

      {data.gagal ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 p-4 text-sm">Data gagal dimuat. Muat ulang halaman.</div>
      ) : (
        <>
          {data.tab === "kalender" && <TabKalender data={data} />}
          {data.tab === "salin" && <TabSalinPola data={data} />}
          {data.tab === "import" && <TabImport data={data} />}
          {data.tab === "shift" && <TabDaftarShift data={data} />}
          {data.tab === "utama" && <TabShiftUtama data={data} />}
          {data.tab === "riwayat" && <TabRiwayat data={data} />}
        </>
      )}
    </div>
  );
}
