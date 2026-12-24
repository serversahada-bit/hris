import { requireMenu } from "@/lib/auth";
import { todayYmd } from "@/lib/timezone";
import { isBulan, tanggalDalamBulan } from "@/lib/jadwalShift";
import { ensureJadwalShiftTables, getDataKalender, getKaryawanJadwal, getMasterShift, getPolaShift, getRiwayat } from "@/lib/jadwalShiftDb";
import JadwalShiftClient from "./JadwalShiftClient";
import { TAB_JADWAL, type DataJadwalShift, type TabJadwal } from "./tipe";

export const metadata = {
  title: "Jadwal Shift - Great HRIS",
  description: "Atur shift karyawan per tanggal, Shift Utama mingguan, salin pola, dan import Excel.",
};

export const revalidate = 0;

export default async function JadwalShiftPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; bulan?: string | string[] }> }) {
  await requireMenu("jadwal_shift");
  const params = await searchParams;
  const tab = (TAB_JADWAL as readonly string[]).includes(String(params.tab)) ? (params.tab as TabJadwal) : "kalender";
  const hariIni = todayYmd();
  const bulan = isBulan(params.bulan) ? params.bulan : hariIni.slice(0, 7);

  const data: DataJadwalShift = { tab, bulan, hariIni, master: [], pola: [], karyawan: [], tanggal: [], sel: {}, riwayat: [], gagal: false };
  try {
    await ensureJadwalShiftTables();
    [data.master, data.pola, data.karyawan] = await Promise.all([getMasterShift(), getPolaShift(), getKaryawanJadwal()]);
    if (tab === "kalender") {
      data.tanggal = tanggalDalamBulan(bulan);
      data.sel = await getDataKalender(
        data.karyawan.map((k) => k.id),
        data.tanggal[0],
        data.tanggal[data.tanggal.length - 1]
      );
    }
    if (tab === "riwayat") data.riwayat = await getRiwayat(500);
  } catch (error) {
    console.error("Gagal memuat Jadwal Shift:", error);
    data.gagal = true;
  }

  return <JadwalShiftClient key={`${tab}-${bulan}`} data={data} />;
}
