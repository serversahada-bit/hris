import { punyaAkses, requireMenu } from "@/lib/auth";
import { PENGATURAN_AWAL, geserPeriode, isPeriode, type PengaturanBadge } from "@/lib/badgeKpi";
import {
  ensureBadgeKpiTables,
  getBarisPeriode,
  getDaftarPeriodeAda,
  getPengaturanAktif,
  getPengaturanPeriode,
  hitungBelumNotif,
  periodeSekarang,
  type BarisNilai,
} from "@/lib/badgeKpiDb";
import NilaiBadgeClient from "./NilaiBadgeClient";

export const metadata = {
  title: "Nilai Badge - Great HRIS",
  description: "Input nilai Kinerja, Marketing, dan Perilaku untuk badge KPI bulanan karyawan.",
};

export const revalidate = 0;

export type DataNilaiBadge = {
  periode: string;
  periodeMaks: string;
  baris: BarisNilai[];
  /** Pengaturan yang dikunci untuk bulan ini; null = belum ada nilai yang disimpan. */
  pengaturanPeriode: PengaturanBadge | null;
  pengaturanAktif: PengaturanBadge;
  daftarPeriode: string[];
  belumNotif: number;
  bisaPengaturan: boolean;
  gagal: boolean;
};

export default async function NilaiBadgePage({ searchParams }: { searchParams: Promise<{ periode?: string | string[] }> }) {
  const user = await requireMenu("nilai_badge");
  const params = await searchParams;
  const periodeMaks = periodeSekarang();
  const diminta = typeof params.periode === "string" ? params.periode : "";
  // Default bulan lalu: penilaian biasanya untuk bulan yang sudah selesai.
  const periode = isPeriode(diminta) && diminta <= periodeMaks ? diminta : geserPeriode(periodeMaks, -1);

  const data: DataNilaiBadge = {
    periode,
    periodeMaks,
    baris: [],
    pengaturanPeriode: null,
    pengaturanAktif: PENGATURAN_AWAL,
    daftarPeriode: [],
    belumNotif: 0,
    bisaPengaturan: punyaAkses(user, "pengaturan_badge"),
    gagal: false,
  };
  try {
    await ensureBadgeKpiTables();
    [data.baris, data.pengaturanPeriode, data.pengaturanAktif, data.daftarPeriode, data.belumNotif] = await Promise.all([
      getBarisPeriode(periode),
      getPengaturanPeriode(periode),
      getPengaturanAktif(),
      getDaftarPeriodeAda(),
      hitungBelumNotif(periode),
    ]);
  } catch (error) {
    console.error("Gagal memuat nilai badge:", error);
    data.gagal = true;
  }

  return <NilaiBadgeClient key={periode} data={data} />;
}
