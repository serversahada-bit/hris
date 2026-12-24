import { getUserDenganAkses } from "@/lib/auth";
import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import db from '@/lib/db';
import { gelarSql } from "@/lib/pangkat";
import { ensureJadwalShiftTables, getJadwalRentang, jadwalPresensi, kunciJadwal } from "@/lib/jadwalShiftDb";

/*
 * Export Excel V.2 — satu tabel datar (tanpa dipisah per hari).
 * Kolom A-C: Tanggal, Shift Masuk, Shift Pulang dari menu Jadwal Shift:
 *  - sudah absen : jadwal yang tersimpan di presensi saat absen (absen lama: jadwal yang berlaku sekarang)
 *  - belum absen : jadwal khusus tanggal itu, atau Shift Utama karyawan.
 * Menit terlambat dihitung dari Shift Masuk. Pulang Cepat & Nama Shift ada di kolom paling kanan.
 */

const SITE_BASE = 'https://great.ptslu.id/';
const MAX_HARI = 366;

// ---- Tanggal: semua dihitung sebagai UTC murni supaya tidak bergeser oleh timezone server ----
const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const ymdToUtc = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const utcToYmd = (dt: Date) => dt.toISOString().slice(0, 10);
const addDays = (dt: Date, n: number) => new Date(dt.getTime() + n * 86400000);

const todayJakarta = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const getRange = (tanggal: string, range: string, customStart: string, customEnd: string) => {
  const ref = ymdToUtc(tanggal);
  let start: Date;
  let end: Date;

  if (range === 'custom') {
    start = isYmd(customStart) ? ymdToUtc(customStart) : ref;
    end = isYmd(customEnd) ? ymdToUtc(customEnd) : ref;
    if (start > end) [start, end] = [end, start];
  } else if (range === 'monthly') {
    start = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
    end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0));
  } else {
    // weekly: Senin - Minggu
    const dow = ref.getUTCDay();
    start = addDays(ref, dow === 0 ? -6 : 1 - dow);
    end = addDays(start, 6);
  }

  const dates: Date[] = [];
  for (let dt = start; dt <= end && dates.length < MAX_HARI; dt = addDays(dt, 1)) dates.push(dt);
  return { start: utcToYmd(start), end: utcToYmd(end), dates };
};

// ---- Jam ----
const timeToSec = (t: unknown): number | null => {
  if (t == null) return null;
  const m = String(t).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
  return sec > 0 ? sec : null; // 00:00:00 dianggap kosong
};
/** Nilai waktu Excel = pecahan hari. Detik dibuang supaya tampil sama dengan aplikasi (HH:MM). */
const secToExcelTime = (sec: number) => Math.floor(sec / 60) * 60 / 86400;

const fotoUrl = (f: string) => (f.startsWith('http') ? f : SITE_BASE + f.replace(/^\/+/, ''));

export async function GET(request: Request) {
  if (!(await getUserDenganAkses("kehadiran_export_v2"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const tab = searchParams.get('tab') === 'streamer' ? 'streamer' : 'tetap';
  const range = searchParams.get('range') || 'weekly';
  const filter = searchParams.get('filter') === 'late' ? 'late' : 'all';
  const tanggalParam = searchParams.get('tanggal') || '';
  const tanggal = isYmd(tanggalParam) ? tanggalParam : todayJakarta();

  const { start, end, dates } = getRange(
    tanggal,
    range,
    searchParams.get('start_date') || '',
    searchParams.get('end_date') || ''
  );

  const whereMode =
    tab === 'streamer'
      ? "AND k.jenis_jadwal IN ('Shift Streamer','Shift TikTok','Shift Shopee')"
      : "AND (k.jenis_jadwal IS NULL OR k.jenis_jadwal='' OR k.jenis_jadwal='Tetap')";

  try {
    const [employees]: any = await db.query(
      `SELECT k.id, k.nama, k.organisasi, ${gelarSql("k")} AS jabatan, k.jenis_jadwal,
              k.jam_jadwal_masuk, k.jam_jadwal_pulang
         FROM karyawan k
        WHERE (k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif')
          ${whereMode}
        ORDER BY k.nama ASC`
    );

    await ensureJadwalShiftTables();
    const jadwalMap = await getJadwalRentang((employees as { id: number }[]).map((e) => Number(e.id)), start, end);
    const presensiMap: Record<string, Record<number, any>> = {};
    if (employees.length > 0) {
      const empIds = employees.map((e: any) => e.id);
      const [rows]: any = await db.query(
        `SELECT karyawan_id, tanggal, jam_masuk, jam_pulang, foto_masuk, foto_pulang, status, catatan,
                nama_shift, jadwal_masuk, jadwal_pulang, menit_terlambat, status_pulang, menit_pulang_cepat
           FROM presensi
          WHERE tanggal BETWEEN ? AND ?
            AND karyawan_id IN (${empIds.map(() => '?').join(',')})`,
        [start, end, ...empIds]
      );
      for (const p of rows) {
        const t =
          p.tanggal instanceof Date
            ? `${p.tanggal.getFullYear()}-${String(p.tanggal.getMonth() + 1).padStart(2, '0')}-${String(p.tanggal.getDate()).padStart(2, '0')}`
            : String(p.tanggal).slice(0, 10);
        (presensiMap[t] ||= {})[Number(p.karyawan_id)] = p;
      }
    }

    // ---- Workbook ----
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Great HRIS';
    const ws = wb.addWorksheet('Presensi', {
      views: [{ state: 'frozen', xSplit: 0, ySplit: 5 }],
    });

    const columns: { header: string; width: number }[] = [
      { header: 'Tanggal', width: 12 },
      { header: 'Shift Masuk', width: 11 },
      { header: 'Shift Pulang', width: 11 },
      { header: 'No', width: 5 },
      { header: 'Nama', width: 34 },
      { header: 'Organisasi', width: 22 },
      { header: 'Jabatan', width: 32 },
      { header: 'Masuk', width: 8 },
      { header: 'Foto Masuk', width: 11 },
      { header: 'Pulang', width: 8 },
      { header: 'Foto Pulang', width: 11 },
      { header: 'Terlambat (Menit)', width: 16 },
      { header: 'Status', width: 14 },
      { header: 'Catatan', width: 30 },
      { header: 'Pulang Cepat (Menit)', width: 18 },
      { header: 'Nama Shift', width: 22 },
    ];
    ws.columns = columns.map((c) => ({ width: c.width }));
    const lastCol = columns.length;

    const labelScope = tab === 'streamer' ? 'Jadwal Streamer' : 'Jadwal Tetap';
    const labelRange = range === 'monthly' ? 'bulanan' : range === 'custom' ? 'custom' : 'mingguan';
    const labelFilter = filter === 'late' ? 'Hanya yang Terlambat' : 'Semua Data Kehadiran';

    const info: [string, Partial<ExcelJS.Font>][] = [
      [`Data Presensi (V.2), ${start} s.d ${end}`, { bold: true, size: 14 }],
      ['PT Sahada Laku Utama', { bold: true }],
      [`Scope: ${labelScope} • Mode: ${labelRange}`, { bold: true, color: { argb: 'FF64748B' } }],
      [`Filter: ${labelFilter}`, { bold: true, color: { argb: 'FF64748B' } }],
    ];
    info.forEach(([text, font], i) => {
      const row = ws.getRow(i + 1);
      row.getCell(1).value = text;
      row.getCell(1).font = font;
      ws.mergeCells(i + 1, 1, i + 1, lastCol);
    });

    const border: Partial<ExcelJS.Borders> = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };

    const headerRow = ws.getRow(5);
    columns.forEach((c, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = c.header;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D28D9' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = border;
    });
    headerRow.height = 20;

    let rowCount = 0;

    for (const dt of dates) {
      const tgl = utcToYmd(dt);
      let no = 0;

      for (const k of employees) {
        const p = presensiMap[tgl]?.[Number(k.id)] || {};

        const efektif = jadwalMap.get(kunciJadwal(Number(k.id), tgl)) ?? null;
        const jadwal = p.karyawan_id ? jadwalPresensi(p, efektif) : efektif;
        const shiftMasuk: number | null = !jadwal || jadwal.libur ? null : timeToSec(jadwal.masuk);
        const shiftPulang: number | null = shiftMasuk === null ? null : timeToSec(jadwal?.pulang);
        const libur = shiftMasuk === null;

        const jamMasuk = timeToSec(p.jam_masuk);
        const jamPulang = timeToSec(p.jam_pulang);

        // Hari libur (Minggu jadwal tetap) hanya ditampilkan bila karyawan tsb memang absen.
        if (libur && jamMasuk === null && jamPulang === null) continue;

        const statusDb = String(p.status || '');
        const status = statusDb || (jamMasuk !== null ? 'Hadir' : libur ? 'Libur' : 'Belum Absen');

        let lateMinutes: number | null = null;
        if (jamMasuk !== null && shiftMasuk !== null) {
          const diff = Math.floor((jamMasuk - shiftMasuk) / 60);
          if (diff > 0) lateMinutes = diff;
        }
        const statusLate = /telat|lambat|late/i.test(statusDb);
        if (filter === 'late' && lateMinutes === null && !statusLate) continue;

        no++;
        rowCount++;

        const fotoMasuk = String(p.foto_masuk || '').trim();
        const fotoPulang = String(p.foto_pulang || '').trim();

        const row = ws.addRow([
          dt,
          libur ? 'Libur' : secToExcelTime(shiftMasuk as number),
          shiftPulang !== null ? secToExcelTime(shiftPulang) : libur ? 'Libur' : '-',
          no,
          k.nama || '',
          k.organisasi || '',
          k.jabatan || '',
          jamMasuk !== null ? secToExcelTime(jamMasuk) : '',
          fotoMasuk ? { text: 'Lihat', hyperlink: fotoUrl(fotoMasuk) } : '',
          jamPulang !== null ? secToExcelTime(jamPulang) : '',
          fotoPulang ? { text: 'Lihat', hyperlink: fotoUrl(fotoPulang) } : '',
          lateMinutes !== null ? lateMinutes : '-',
          status,
          p.catatan || '',
          p.status_pulang === 'Pulang Cepat' ? Number(p.menit_pulang_cepat) || 0 : '-',
          jadwal?.nama || '',
        ]);

        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (col > lastCol) return;
          cell.border = border;
          cell.alignment = { vertical: 'top' };
        });
        row.getCell(1).numFmt = 'dd/mm/yyyy';
        [2, 3, 8, 10].forEach((c) => {
          row.getCell(c).numFmt = 'hh:mm';
          row.getCell(c).alignment = { vertical: 'top', horizontal: 'center' };
        });
        [9, 11].forEach((c) => {
          if (row.getCell(c).value) row.getCell(c).font = { color: { argb: 'FF0563C1' }, underline: true };
        });
        row.getCell(4).alignment = { vertical: 'top', horizontal: 'center' };
        row.getCell(12).alignment = { vertical: 'top', horizontal: 'center' };
        if (lateMinutes !== null) row.getCell(12).font = { bold: true, color: { argb: 'FFE11D48' } };
        if (statusLate) row.getCell(13).font = { color: { argb: 'FFE11D48' } };
        row.getCell(15).alignment = { vertical: 'top', horizontal: 'center' };
        if (p.status_pulang === 'Pulang Cepat') row.getCell(15).font = { bold: true, color: { argb: 'FFEA580C' } };
      }
    }

    if (rowCount === 0) {
      const r = ws.addRow(['Tidak ada data sesuai filter pada rentang tanggal ini.']);
      ws.mergeCells(r.number, 1, r.number, lastCol);
      r.getCell(1).font = { bold: true, color: { argb: 'FF64748B' } };
    } else {
      ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + rowCount, column: lastCol } };
    }

    const buffer = await wb.xlsx.writeBuffer();
    const filename = `presensi_v2_${tab}_${labelRange}_${start}_${end}.xlsx`;

    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Export V.2 error:', error);
    return new NextResponse('Export Failed', { status: 500 });
  }
}
