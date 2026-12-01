import db from "@/lib/db";
import DashboardLayoutClient from "@/components/DashboardLayoutClient";
import { punyaAkses, requireUser } from "@/lib/auth";

export const metadata = {
  title: "Dashboard - Great HRIS",
  description: "Admin Portal",
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Layout tidak dirender ulang saat pindah halaman; cek akses per halaman tetap ada di masing-masing page.
  const user = await requireUser();

  // Badge hanya untuk user yang punya akses ke menunya. Tabel belum ada / query gagal = 0.
  const hitung = async (sql: string) => {
    try {
      const [rows] = await db.query(sql);
      return Number((rows as { c: number }[])[0]?.c ?? 0);
    } catch {
      return 0;
    }
  };

  const pendingIzinCount = punyaAkses(user, "izin")
    ? await hitung(
        `SELECT COUNT(*) AS c FROM pengajuan_izin WHERE status = 'Pending' AND (manager_status IS NULL OR manager_status = 'Pending')`
      )
    : 0;
  const pendingLegalitasCount = punyaAkses(user, "legalitas")
    ? await hitung(`SELECT COUNT(*) AS c FROM pengajuan_legalitas WHERE status = 'Pending'`)
    : 0;

  return (
    <DashboardLayoutClient
      pendingIzinCount={pendingIzinCount}
      pendingLegalitasCount={pendingLegalitasCount}
      userName={user.nama}
      roleLabel={user.roleLabel}
      menus={user.menus}
    >
      {children}
    </DashboardLayoutClient>
  );
}
