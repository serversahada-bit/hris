import { getUserDenganAkses } from "@/lib/auth";
import { normalizeYmd, wibParts } from "@/lib/timezone";
import { selisihDatangMenit } from "@/lib/jadwalShift";
import { ensureJadwalShiftTables, getJadwalRentang, jadwalPresensi, kunciJadwal } from "@/lib/jadwalShiftDb";
import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { getExportPeriodLabel, getMonthName } from "@/app/(dashboard)/ranking/ranking-utils";

export const runtime = "nodejs";
export const revalidate = 0;

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isValidYmd(value: string | null) {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function normalizeMonth(value: string | null) {
  const month = Number(value);
  if (Number.isInteger(month) && month >= 1 && month <= 12) {
    return String(month).padStart(2, "0");
  }

  return String(wibParts().month).padStart(2, "0");
}

function normalizeYear(value: string | null) {
  const year = Number(value);
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) {
    return String(year);
  }

  return String(wibParts().year);
}

export async function GET(request: NextRequest) {
  if (!(await getUserDenganAkses("ranking"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const filterType = searchParams.get("filter_type") === "range" ? "range" : "month";

  let startDate = searchParams.get("start_date");
  let endDate = searchParams.get("end_date");
  const month = normalizeMonth(searchParams.get("month"));
  const year = normalizeYear(searchParams.get("year"));

  if (filterType === "range") {
    if (!isValidYmd(startDate)) {
      startDate = `${year}-${month}-01`;
    }
    if (!isValidYmd(endDate)) {
      endDate = `${year}-${month}-31`;
    }
    if (startDate! > endDate!) {
      const temp = startDate;
      startDate = endDate;
      endDate = temp;
    }
  } else {
    startDate = `${year}-${month}-01`;
    const endDay = new Date(Number(year), Number(month), 0).getDate();
    endDate = `${year}-${month}-${String(endDay).padStart(2, "0")}`;
  }

  // Juara 1 tiap tanggal = datang paling awal dibanding jam masuk shift masing-masing (seri dihitung semua).
  // Absen di hari Libur (tanpa jadwal masuk) tetap dihitung hadir, tapi tidak ikut perebutan Juara 1.
  let rows: Array<{
    nama: string | null;
    jabatan: string | null;
    total_hadir: number;
    total_rank_1: number;
  }> = [];

  try {
    await ensureJadwalShiftTables();
    const [result] = await db.query(
      `SELECT p.karyawan_id, p.tanggal, p.jam_masuk, p.nama_shift, p.jadwal_masuk, p.jadwal_pulang, k.nama, k.jabatan
         FROM presensi p
         JOIN karyawan k ON k.id = p.karyawan_id
        WHERE p.tanggal BETWEEN ? AND ?
          AND p.jam_masuk IS NOT NULL AND p.jam_masuk != '00:00:00'
          AND (k.status_karyawan != 'Non-Aktif' OR k.status_karyawan IS NULL)`,
      [startDate, endDate]
    );
    const presensi = result as Record<string, unknown>[];
    // Absen sebelum fitur Jadwal Shift belum menyimpan jadwal; pakai jadwal yang berlaku tanggal itu.
    const jadwal = await getJadwalRentang(
      presensi.filter((p) => !p.nama_shift).map((p) => Number(p.karyawan_id)),
      startDate!,
      endDate!
    );

    const perKaryawan = new Map<number, { nama: string | null; jabatan: string | null; total_hadir: number; total_rank_1: number }>();
    const terbaik = new Map<string, { selisih: number; ids: number[] }>();
    for (const p of presensi) {
      const id = Number(p.karyawan_id);
      const tgl = normalizeYmd(p.tanggal) ?? "";
      const item = perKaryawan.get(id) ?? { nama: p.nama as string | null, jabatan: p.jabatan as string | null, total_hadir: 0, total_rank_1: 0 };
      item.total_hadir++;
      perKaryawan.set(id, item);

      const j = jadwalPresensi(p, jadwal.get(kunciJadwal(id, tgl)));
      const selisih = j && !j.libur ? selisihDatangMenit(j.masuk, p.jam_masuk) : null;
      if (selisih === null) continue;
      const juara = terbaik.get(tgl);
      if (!juara || selisih > juara.selisih) terbaik.set(tgl, { selisih, ids: [id] });
      else if (selisih === juara.selisih) juara.ids.push(id);
    }
    for (const { ids } of terbaik.values()) for (const id of ids) perKaryawan.get(id)!.total_rank_1++;

    rows = [...perKaryawan.values()].sort(
      (a, b) => b.total_rank_1 - a.total_rank_1 || b.total_hadir - a.total_hadir || String(a.nama ?? "").localeCompare(String(b.nama ?? ""))
    );
  } catch (error) {
    console.error("Export ranking query failed:", error);
    return new NextResponse("Export Query Error", { status: 500 });
  }

  const label = getExportPeriodLabel(filterType, month, year, startDate!, endDate!);
  const fileName =
    filterType === "range"
      ? `Rekap_Juara1_${startDate}_sd_${endDate}.xls`
      : `Rekap_Juara1_${getMonthName(Number(month))}_${year}.xls`;

  let html = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:x='urn:schemas-microsoft-com:office:excel' xmlns='http://www.w3.org/TR/REC-html40'>";
  html += "<head><meta charset='UTF-8'></head><body>";
  html += "<table border='1'>";
  html += `
    <thead>
      <tr>
        <th colspan='5' style='background-color: #4f46e5; color: white; height: 30px; font-weight: bold;'>
          Rekap Juara 1 Kedatangan Paling Awal - ${escapeHtml(label)}
        </th>
      </tr>
      <tr>
        <th colspan='5' style='background-color: #f1f5f9; text-align: center; font-size: 11px; font-style: italic;'>
          *Juara 1 = datang paling awal dibanding jam masuk shift masing-masing (absen di hari Libur tidak ikut dihitung juara)
        </th>
      </tr>
      <tr>
        <th style='background-color: #e0e7ff; font-weight: bold;'>Peringkat</th>
        <th style='background-color: #e0e7ff; font-weight: bold;'>Nama Karyawan</th>
        <th style='background-color: #e0e7ff; font-weight: bold;'>Jabatan</th>
        <th style='background-color: #e0e7ff; font-weight: bold;'>Total Kehadiran</th>
        <th style='background-color: #e0e7ff; font-weight: bold;'>Total Mendapat Peringkat 1</th>
      </tr>
    </thead>
    <tbody>
  `;

  if (rows.length === 0) {
    html += "<tr><td colspan='5' style='text-align:center;'>Tidak ada data presensi pada periode tersebut.</td></tr>";
  } else {
    rows.forEach((row, index) => {
      html += `
        <tr>
          <td style='text-align: center;'>${index + 1}</td>
          <td>${escapeHtml(row.nama)}</td>
          <td>${escapeHtml(row.jabatan)}</td>
          <td style='text-align: center;'>${escapeHtml(row.total_hadir)} Hari</td>
          <td style='text-align: center; font-weight: bold;'>${escapeHtml(row.total_rank_1)} Kali</td>
        </tr>
      `;
    });
  }

  html += "</tbody></table></body></html>";

  return new NextResponse(html, {
    headers: {
      "Content-Type": "application/vnd.ms-excel; charset=UTF-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}
