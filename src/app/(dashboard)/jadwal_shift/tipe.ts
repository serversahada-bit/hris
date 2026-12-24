import type { PolaShift, ShiftMaster } from "@/lib/jadwalShift";
import type { BarisRiwayat, KaryawanJadwal, SelKalender } from "@/lib/jadwalShiftDb";

export const TAB_JADWAL = ["kalender", "salin", "import", "shift", "utama", "riwayat"] as const;
export type TabJadwal = (typeof TAB_JADWAL)[number];

export type DataJadwalShift = {
  tab: TabJadwal;
  bulan: string;
  hariIni: string;
  master: ShiftMaster[];
  pola: PolaShift[];
  karyawan: KaryawanJadwal[];
  /** Kalender: tanggal sebulan + sel per kunci "karyawanId|YYYY-MM-DD". */
  tanggal: string[];
  sel: Record<string, SelKalender>;
  riwayat: BarisRiwayat[];
  gagal: boolean;
};
