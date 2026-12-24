import { getUserDenganAkses } from "@/lib/auth";
import { todayYmd, toYmd } from "@/lib/timezone";
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { gelarSql } from "@/lib/pangkat";
import { keDetik, teksJadwal } from "@/lib/jadwalShift";
import { ensureJadwalShiftTables, getJadwalRentang, jadwalPresensi, kunciJadwal } from "@/lib/jadwalShiftDb";

const dateRangeList = (start: Date, end: Date) => {
  const arr = [];
  let dt = new Date(start);
  while (dt <= end) {
    arr.push(toYmd(dt));
    dt.setDate(dt.getDate() + 1);
  }
  return arr;
};

const getRangeDates = (tanggalPilih: string, range: string, customStart: string, customEnd: string) => {
  const refDate = new Date(tanggalPilih);
  let start = new Date(refDate);
  let end = new Date(refDate);

  if (range === 'custom') {
    start = customStart ? new Date(customStart) : refDate;
    end = customEnd ? new Date(customEnd) : refDate;
  } else if (range === 'monthly') {
    start = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
    end = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0);
  } else {
    // weekly (Monday to Sunday)
    const day = start.getDay();
    const diff = start.getDate() - day + (day === 0 ? -6 : 1);
    start = new Date(start.setDate(diff));
    end = new Date(start);
    end.setDate(end.getDate() + 6);
  }

  if (start > end) {
    const temp = start;
    start = end;
    end = temp;
  }

  return { 
    start: toYmd(start),
    end: toYmd(end),
    dateList: dateRangeList(start, end)
  };
};

export async function GET(request: Request) {
  if (!(await getUserDenganAkses("kehadiran_export"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const tab = searchParams.get('tab') || 'tetap';
  const range = searchParams.get('range') || 'weekly';
  const filter = searchParams.get('filter') || 'all';
  const tanggal = searchParams.get('tanggal') || todayYmd();
  const start_date = searchParams.get('start_date') || '';
  const end_date = searchParams.get('end_date') || '';

  const { start: expStart, end: expEnd, dateList } = getRangeDates(tanggal, range, start_date, end_date);

  const whereMode = tab === 'streamer' 
    ? "AND k.jenis_jadwal IN ('Shift Streamer','Shift TikTok','Shift Shopee')"
    : "AND (k.jenis_jadwal IS NULL OR k.jenis_jadwal='' OR k.jenis_jadwal='Tetap')";

  try {
    const sqlEmp = `
      SELECT k.id, k.nama, k.organisasi, ${gelarSql("k")} AS jabatan, k.jenis_jadwal
      FROM karyawan k
      WHERE (k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif')
        ${whereMode}
      ORDER BY k.nama ASC
    `;
    const [employees]: any = await db.query(sqlEmp);
    
    let presensiMap: any = {};
    await ensureJadwalShiftTables();
    const jadwalMap = await getJadwalRentang((employees as { id: number }[]).map((e) => Number(e.id)), expStart, expEnd);

    if (employees.length > 0) {
      const empIds = employees.map((e: any) => e.id);
      const placeholders = empIds.map(() => '?').join(',');
      
      const sqlP = `
        SELECT * FROM presensi 
        WHERE tanggal BETWEEN ? AND ? 
        AND karyawan_id IN (${placeholders})
      `;
      const [presensiRows]: any = await db.query(sqlP, [expStart, expEnd, ...empIds]);
      
      presensiRows.forEach((p: any) => {
        const t = (p.tanggal instanceof Date)
          ? toYmd(p.tanggal)
          : String(p.tanggal);
        const k = Number(p.karyawan_id);
        if (!presensiMap[t]) presensiMap[t] = {};
        presensiMap[t][k] = p;
      });
    }

    const labelScope = tab === 'streamer' ? 'streamer' : 'tetap';
    const labelRange = range === 'monthly' ? 'bulanan' : (range === 'custom' ? 'custom' : 'mingguan');
    const labelFilter = filter === 'late' ? 'Hanya yang Terlambat' : 'Semua Data Kehadiran';
    const filename = `presensi_${labelScope}_${labelRange}_${expStart}_${expEnd}.xls`;
    const title1 = `Data Presensi (Dipisah Per Hari), ${expStart} s.d ${expEnd}`;
    const SITE_BASE = 'https://great.ptslu.id/';

    let html = `<html><head><meta charset='UTF-8'></head><body>`;
    html += `<table border='0' cellpadding='4' cellspacing='0'>
      <tr><td colspan='30' style='font-weight:bold; font-size:16px;'>${title1}</td></tr>
      <tr><td colspan='30' style='font-weight:bold;'>PT Sahada Laku Utama</td></tr>
      <tr><td colspan='30' style='color:#64748b; font-weight:bold;'>Scope: ${tab === 'streamer' ? 'Jadwal Streamer' : 'Jadwal Tetap'} • Mode: ${labelRange}</td></tr>
      <tr><td colspan='30' style='color:#64748b; font-weight:bold;'>Filter: ${labelFilter}</td></tr>
    </table>`;

    dateList.forEach(tgl => {
      const dt = new Date(tgl);
      const daysIndo = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
      const monthsIndo = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
      const tglHuman = `${daysIndo[dt.getDay()]}, ${dt.getDate()} ${monthsIndo[dt.getMonth()]} ${dt.getFullYear()}`;

      html += `<table border='0' cellpadding='4' cellspacing='0' style='margin-top:14px;'>
        <tr><td colspan='30' style='font-weight:bold; font-size:14px;'>${tglHuman} (${tgl})</td></tr>`;
      html += `</table>`;

      html += `<table border='1' cellpadding='5' cellspacing='0' style='border-collapse:collapse; margin-top:8px; width:100%;'>
        <tr style='background:#6d28d9; color:#ffffff; font-weight:bold;'>
          <td>No</td><td>Nama</td><td>Organisasi</td><td>Jabatan</td><td>Shift</td>
          <td>Masuk</td><td>Foto Masuk</td><td>Pulang</td><td>Foto Pulang</td>
          <td>Terlambat (Menit)</td><td>Pulang Cepat (Menit)</td><td>Status</td><td>Catatan</td>
        </tr>`;

      let no = 0;
      let hasRow = false;

      employees.forEach((k: any) => {
        const kid = Number(k.id);
        const p = presensiMap[tgl]?.[kid] || {};
        
        // Jadwal dari menu Jadwal Shift: yang tersimpan saat absen, atau yang berlaku tanggal itu.
        const efektif = jadwalMap.get(kunciJadwal(kid, tgl)) ?? null;
        const jadwal = p.karyawan_id ? jadwalPresensi(p, efektif) : efektif;
        const shift = teksJadwal(jadwal);

        const jm = p.jam_masuk ? String(p.jam_masuk).substring(0,5) : '';
        const jp = p.jam_pulang ? String(p.jam_pulang).substring(0,5) : '';
        const statusDb = p.status || '';
        const catatanDb = p.catatan || '';
        const foto_masuk = p.foto_masuk || '';
        const foto_pulang = p.foto_pulang || '';

        const status = statusDb || (jm ? 'Hadir' : 'Belum Absen');
        let isLate = false;
        let lateMinutes: number | null = null;

        if (statusDb.toLowerCase().includes('telat') || statusDb.toLowerCase().includes('lambat') || statusDb.toLowerCase().includes('late')) {
          isLate = true;
        }

        const detikJadwal = jadwal && !jadwal.libur ? keDetik(jadwal.masuk) : null;
        const detikMasuk = keDetik(p.jam_masuk);
        if (detikJadwal !== null && detikMasuk !== null) {
          const diff = Math.floor((detikMasuk - detikJadwal) / 60);
          if (diff > 0) {
            isLate = true;
            lateMinutes = diff;
          }
        }
        const pulangCepat = p.status_pulang === 'Pulang Cepat' ? Number(p.menit_pulang_cepat) || 0 : null;

        if (filter === 'late' && !isLate) return;

        no++;
        hasRow = true;

        const fotoMasukCell = foto_masuk ? `<a href="${foto_masuk.startsWith('http') ? foto_masuk : SITE_BASE + foto_masuk}" target="_blank">Lihat</a>` : '';
        const fotoPulangCell = foto_pulang ? `<a href="${foto_pulang.startsWith('http') ? foto_pulang : SITE_BASE + foto_pulang}" target="_blank">Lihat</a>` : '';

        html += `<tr>
          <td>${no}</td>
          <td>${k.nama || ''}</td>
          <td>${k.organisasi || ''}</td>
          <td>${k.jabatan || ''}</td>
          <td>${shift}</td>
          <td>${jm}</td>
          <td>${fotoMasukCell}</td>
          <td>${jp}</td>
          <td>${fotoPulangCell}</td>
          <td>${lateMinutes !== null ? lateMinutes : '-'}</td>
          <td>${pulangCepat !== null ? pulangCepat : '-'}</td>
          <td>${status}</td>
          <td>${catatanDb}</td>
        </tr>`;
      });

      if (!hasRow) {
        html += `<tr><td colspan='13' style='padding:8px; color:#64748b; font-weight:bold;'>Tidak ada data sesuai filter pada tanggal ini.</td></tr>`;
      }
      html += `</table><table border='0' cellpadding='2' cellspacing='0'><tr><td>&nbsp;</td></tr></table>`;
    });

    html += `</body></html>`;

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'application/vnd.ms-excel; charset=UTF-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Pragma': 'no-cache',
        'Expires': '0'
      }
    });

  } catch (error) {
    console.error("Export error:", error);
    return new NextResponse("Export Failed", { status: 500 });
  }
}
