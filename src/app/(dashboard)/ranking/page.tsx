import { requireMenu } from "@/lib/auth";
import db from "@/lib/db";
import RankingClient from "./RankingClient";
import { getRankingPhoto, parseDateParam, type RankingRow } from "./ranking-utils";
import { gelarSql } from "@/lib/pangkat";
import { selisihDatangMenit } from "@/lib/jadwalShift";
import { ensureJadwalShiftTables, getJadwalRentang, jadwalPresensi, kunciJadwal } from "@/lib/jadwalShiftDb";

export const metadata = {
  title: "Ranking Absen - Great HRIS",
  description: "Leaderboard kedatangan karyawan berdasarkan selisih jam masuk terhadap jam shift masing-masing.",
};

export const revalidate = 0;

export default async function RankingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  await requireMenu("ranking");

  const selectedDate = parseDateParam(typeof params.tanggal === "string" ? params.tanggal : undefined);

  const sql = `
    SELECT
      p.karyawan_id,
      p.jam_masuk,
      p.status,
      p.foto_masuk,
      p.nama_shift,
      p.jadwal_masuk,
      p.jadwal_pulang,
      k.nama,
      ${gelarSql("k")} AS jabatan,
      k.foto AS foto_profil
    FROM presensi p
    JOIN karyawan k ON p.karyawan_id = k.id
    WHERE p.tanggal = ?
      AND p.jam_masuk IS NOT NULL AND p.jam_masuk != '00:00:00'
      AND (k.status_karyawan != 'Non-Aktif' OR k.status_karyawan IS NULL)
    ORDER BY p.jam_masuk ASC
  `;

  let ranking: RankingRow[] = [];

  try {
    await ensureJadwalShiftTables();
    const [rows] = await db.query(sql, [selectedDate]);
    const data = rows as (RankingRow & Record<string, unknown>)[];
    // Absen sebelum fitur Jadwal Shift belum menyimpan jadwal; pakai jadwal yang berlaku tanggal itu.
    const jadwal = await getJadwalRentang(
      data.filter((r) => !r.nama_shift).map((r) => Number(r.karyawan_id)),
      selectedDate,
      selectedDate
    );
    ranking = data
      .map((row) => {
        const j = jadwalPresensi(row, jadwal.get(kunciJadwal(Number(row.karyawan_id), selectedDate)));
        return {
          jam_masuk: row.jam_masuk,
          status: row.status,
          nama: row.nama,
          jabatan: row.jabatan,
          foto_masuk: getRankingPhoto(row),
          foto_profil: null,
          nama_shift: j?.nama ?? null,
          jadwal_masuk: j && !j.libur ? j.masuk : null,
          selisih_menit: j && !j.libur ? selisihDatangMenit(j.masuk, row.jam_masuk) : null,
        };
      })
      // Diurutkan dari yang datang paling awal dibanding jam shift-nya. Yang tanpa jadwal (absen di hari Libur) di paling bawah.
      .sort((a, b) => {
        if (a.selisih_menit === null || b.selisih_menit === null) return (a.selisih_menit === null ? 1 : 0) - (b.selisih_menit === null ? 1 : 0);
        return b.selisih_menit - a.selisih_menit || String(a.jam_masuk).localeCompare(String(b.jam_masuk));
      });
  } catch (error) {
    console.error("Failed to fetch ranking data:", error);
  }

  return <RankingClient ranking={ranking} selectedDate={selectedDate} />;
}
