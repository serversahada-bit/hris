import { punyaAkses, requireMenu } from "@/lib/auth";
import { todayYmd } from "@/lib/timezone";
import db from "@/lib/db";
import KehadiranClient from "./KehadiranClient";
import { employeeFotoUrl } from "@/lib/employeePhoto";
import { selectJarakKantor } from "@/lib/kantorDb";
import { gelarSql } from "@/lib/pangkat";
import { ensureJadwalShiftTables, getJadwalRentang, jadwalPresensi, kunciJadwal } from "@/lib/jadwalShiftDb";

export default async function KehadiranPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const user = await requireMenu("kehadiran");
  const params = await searchParams;
  const tanggalPilih = typeof params.tanggal === "string" ? params.tanggal : todayYmd();
  const activeTab = typeof params.tab === "string" && params.tab === "streamer" ? "streamer" : "tetap";

  const colors = ['#c7d2fe', '#ddd6fe', '#e9d5ff', '#cbd5e1', '#a5b4fc', '#f5d0fe'];

  await ensureJadwalShiftTables();
  const jarakKantorCols = await selectJarakKantor('p');

  const buildRows = async (mode: 'tetap' | 'streamer') => {
    const whereMode = mode === 'streamer' 
      ? "AND k.jenis_jadwal IN ('Shift Streamer','Shift TikTok','Shift Shopee')"
      : "AND (k.jenis_jadwal IS NULL OR k.jenis_jadwal='' OR k.jenis_jadwal='Tetap')";

    const sql = `
      SELECT
        k.id, k.nama, ${gelarSql("k")} AS jabatan, k.organisasi, k.jenis_jadwal, k.foto,
        p.id AS presensi_id,
        p.jam_masuk,
        p.jam_pulang,
        p.foto_masuk,
        p.foto_pulang,
        p.lokasi_masuk,
        p.lokasi_pulang,
        ${jarakKantorCols},
        p.status AS status_absen,
        p.catatan,
        p.nama_shift,
        p.jadwal_masuk,
        p.jadwal_pulang,
        p.menit_terlambat,
        p.status_pulang,
        p.menit_pulang_cepat
      FROM karyawan k
      LEFT JOIN presensi p
        ON k.id = p.karyawan_id
       AND p.tanggal = ?
      WHERE (k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif')
      ${whereMode}
      ORDER BY k.nama ASC
    `;

    const [rows]: any = await db.query(sql, [tanggalPilih]);
    const jadwalHari = await getJadwalRentang((rows as { id: number }[]).map((r) => Number(r.id)), tanggalPilih, tanggalPilih);

    return rows.map((row: any) => {
      // Jadwal yang tersimpan saat absen (kalau ada), kalau belum absen pakai jadwal yang berlaku tanggal itu.
      const efektif = jadwalHari.get(kunciJadwal(Number(row.id), tanggalPilih)) ?? null;
      const j = row.presensi_id ? jadwalPresensi(row, efektif) : efektif;
      const jadwal = j
        ? { nama: j.nama, masuk: j.masuk, pulang: j.pulang, libur: j.libur, diubah: efektif?.sumber === 'tanggal' }
        : null;
      const nama = row.nama || '';
      const words = nama.trim().split(/\s+/).filter(Boolean);
      let inisial = '??';
      if (words.length >= 2) inisial = (words[0][0] + words[1][0]).toUpperCase();
      else if (words.length === 1) inisial = words[0].substring(0, 2).toUpperCase();

      const idInt = Number(row.id) || 0;
      const avatarBg = colors[idInt % colors.length];

      const foto = (row.foto || '').trim();
      const foto_url = employeeFotoUrl(foto);

      return {
        ...row,
        inisial,
        avatarBg,
        foto,
        foto_url,
        jadwal
      };
    });
  };

  const [listTetap, listStreamer] = await Promise.all([
    buildRows('tetap'),
    buildRows('streamer')
  ]);

  return (
    <KehadiranClient 
      listTetap={listTetap} 
      listStreamer={listStreamer}
      tanggalPilih={tanggalPilih}
      activeTab={activeTab}
      bisaExportV1={punyaAkses(user, "kehadiran_export")}
      bisaExportV2={punyaAkses(user, "kehadiran_export_v2")}
    />
  );
}
