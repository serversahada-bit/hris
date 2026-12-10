import { requireMenu } from "@/lib/auth";
import { PENGATURAN_AWAL, type PengaturanBadge } from "@/lib/badgeKpi";
import {
  ensureBadgeKpiTables,
  getDaftarPeriodeTerkunci,
  getKaryawanAktifRingkas,
  getPengaturanAktif,
  type KaryawanRingkas,
} from "@/lib/badgeKpiDb";
import { getDaftarMaster } from "@/lib/masterData";
import PengaturanBadgeClient from "./PengaturanBadgeClient";

export const metadata = {
  title: "Pengaturan Badge - Great HRIS",
  description: "Nilai maksimum, bobot per Organisasi & Pangkat, dan rentang skor badge KPI per Pangkat.",
};

export const revalidate = 0;

export default async function PengaturanBadgePage() {
  await requireMenu("pengaturan_badge");

  let pengaturan: PengaturanBadge = PENGATURAN_AWAL;
  let terkunci: string[] = [];
  let karyawan: KaryawanRingkas[] = [];
  let organisasi: string[] = [];
  let gagal = false;
  try {
    await ensureBadgeKpiTables();
    [pengaturan, terkunci, karyawan, organisasi] = await Promise.all([
      getPengaturanAktif(),
      getDaftarPeriodeTerkunci(),
      getKaryawanAktifRingkas(),
      getDaftarMaster("organisasi"),
    ]);
  } catch (error) {
    console.error("Gagal memuat pengaturan badge:", error);
    gagal = true;
  }

  return (
    <PengaturanBadgeClient pengaturan={pengaturan} terkunci={terkunci} karyawan={karyawan} organisasiMaster={organisasi} gagal={gagal} />
  );
}
