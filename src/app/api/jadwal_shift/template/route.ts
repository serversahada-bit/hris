import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getUserDenganAkses } from "@/lib/auth";
import { HARI_SINGKAT, hariDariYmd, isBulan, jamPendek, labelBulan, tanggalDalamBulan, warnaShift } from "@/lib/jadwalShift";
import { getJadwalRentang, getKaryawanJadwal, getMasterShift, getPolaShift, kunciJadwal } from "@/lib/jadwalShiftDb";

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7C3AED" } } as const;

/** Template import jadwal sebulan: karyawan aktif × tanggal, sudah terisi jadwal yang berlaku. */
export async function GET(request: NextRequest) {
  if (!(await getUserDenganAkses("jadwal_shift"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const bulan = request.nextUrl.searchParams.get("bulan") ?? "";
  const organisasi = request.nextUrl.searchParams.get("organisasi") ?? "";
  if (!isBulan(bulan)) return NextResponse.json({ message: "Bulan tidak valid" }, { status: 400 });

  const tanggal = tanggalDalamBulan(bulan);
  const [master, pola, semua] = await Promise.all([getMasterShift(), getPolaShift(), getKaryawanJadwal()]);
  const karyawan = organisasi ? semua.filter((k) => k.organisasi === organisasi) : semua;
  const jadwal = await getJadwalRentang(
    karyawan.map((k) => k.id),
    tanggal[0],
    tanggal[tanggal.length - 1]
  );
  const namaPola = new Map(pola.map((p) => [p.id, p.nama]));
  const masterById = new Map(master.map((m) => [m.id, m]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Great HRIS";
  const ws = wb.addWorksheet("Jadwal");
  ws.columns = [
    { header: "ID Sistem", key: "id", width: 10 },
    { header: "ID Karyawan", key: "idKaryawan", width: 14 },
    { header: "Nama", key: "nama", width: 30 },
    { header: "Organisasi", key: "organisasi", width: 18 },
    { header: "Shift Utama", key: "pola", width: 22 },
    ...tanggal.map((t) => ({ header: `${t} (${HARI_SINGKAT[hariDariYmd(t)]})`, key: t, width: 13 })),
  ];
  ws.getRow(1).eachCell((cell, col) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = col > 5 && hariDariYmd(tanggal[col - 6]) === 0 ? { type: "pattern", pattern: "solid", fgColor: { argb: "FFE11D48" } } : HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  ws.getRow(1).height = 32;

  for (const k of karyawan) {
    const isi: Record<string, string | number> = {
      id: k.id,
      idKaryawan: k.idKaryawan,
      nama: k.nama,
      organisasi: k.organisasi,
      pola: k.polaId ? (namaPola.get(k.polaId) ?? "") : "(default)",
    };
    for (const t of tanggal) {
      const j = jadwal.get(kunciJadwal(k.id, t));
      // Jadwal default (karyawan belum punya Shift Utama dan tanpa shift) dibiarkan kosong = tidak diubah.
      if (!j || (j.sumber === "default" && !j.shiftId)) continue;
      const jam = `${jamPendek(j.masuk)}${j.pulang ? `-${jamPendek(j.pulang)}` : ""}`;
      if (j.libur) isi[t] = j.kode;
      else if (j.khusus || !j.shiftId) isi[t] = j.shiftId ? `${j.kode} ${jam}` : jam;
      else isi[t] = j.kode;
    }
    const row = ws.addRow(isi);
    tanggal.forEach((t, i) => {
      const j = jadwal.get(kunciJadwal(k.id, t));
      const cell = row.getCell(6 + i);
      cell.alignment = { horizontal: "center" };
      const m = j?.shiftId ? masterById.get(j.shiftId) : undefined;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: warnaShift(m?.warna).argb } };
      if (j?.sumber === "tanggal") cell.font = { bold: true };
    });
  }
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];

  const daftar = wb.addWorksheet("Daftar Shift");
  daftar.columns = [
    { header: "Kode", key: "kode", width: 8 },
    { header: "Nama", key: "nama", width: 26 },
    { header: "Masuk", key: "masuk", width: 10 },
    { header: "Pulang", key: "pulang", width: 10 },
    { header: "Status", key: "status", width: 12 },
  ];
  daftar.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = HEADER_FILL;
  });
  for (const m of master) {
    daftar.addRow({ kode: m.kode, nama: m.nama, masuk: m.libur ? "-" : jamPendek(m.masuk), pulang: m.libur ? "-" : jamPendek(m.pulang) || "-", status: m.aktif ? "Aktif" : "Nonaktif" });
  }

  const petunjuk = wb.addWorksheet("Petunjuk");
  petunjuk.getColumn(1).width = 110;
  [
    `Jadwal shift ${labelBulan(bulan)}. Hanya sheet pertama ("Jadwal") yang dibaca. Jangan ubah judul kolom.`,
    "Karyawan dicocokkan memakai ID Sistem; kalau ID Sistem kosong, memakai ID Karyawan. Nama, Organisasi & Shift Utama hanya keterangan.",
    "Isi sel tanggal dengan salah satu:",
    "  - Kode shift dari sheet Daftar Shift, mis. R atau L (Libur).",
    "  - Jam khusus masuk-pulang, mis. 10:00-18:00. Kalau jamnya sama persis dengan salah satu shift, otomatis dicatat sebagai shift itu.",
    "  - Kode + jam khusus, mis. R 10:00-18:15 (shift R dengan jam diubah).",
    "Sel kosong atau '-' = tidak diubah. Sel yang hasilnya sama dengan jadwal sekarang juga dilewati.",
    "Sel bercetak tebal = sudah diatur khusus untuk tanggal itu; selain itu mengikuti Shift Utama.",
    "Shift lewat tengah malam (mis. 22:00-06:00) belum didukung.",
    "Kalau karyawan sudah absen di tanggal yang diubah, status Terlambat & Pulang Cepat dihitung ulang. Semua perubahan tercatat di Riwayat.",
  ].forEach((teks) => petunjuk.addRow([teks]));

  const buffer = await wb.xlsx.writeBuffer();
  const namaFile = `Jadwal_Shift_${bulan}${organisasi ? `_${organisasi.replace(/[^A-Za-z0-9]+/g, "_")}` : ""}.xlsx`;
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${namaFile}"`,
      "Cache-Control": "no-store",
    },
  });
}
