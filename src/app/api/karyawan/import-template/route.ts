import { getUserDenganAkses } from "@/lib/auth";
import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { KARYAWAN_IMPORT_FIELDS } from "@/lib/karyawanFields";

export async function GET() {
  if (!(await getUserDenganAkses("karyawan"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Data Karyawan");

  ws.columns = KARYAWAN_IMPORT_FIELDS.map((f) => ({
    header: f.label,
    key: f.key,
    width: Math.max(f.label.length + 4, 18),
  }));

  const headerRow = ws.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3C50E0" } };
  });

  const exampleRow: Record<string, string> = {};
  KARYAWAN_IMPORT_FIELDS.forEach((f) => {
    exampleRow[f.key] = f.example || "";
  });
  ws.addRow(exampleRow);

  // Sheet kedua (import hanya membaca sheet pertama): isian yang wajib per Pangkat.
  const petunjuk = wb.addWorksheet("Petunjuk");
  petunjuk.columns = [
    { header: "Pangkat", key: "pangkat", width: 16 },
    { header: "Organisasi", key: "organisasi", width: 14 },
    { header: "Posisi", key: "posisi", width: 14 },
    { header: "Jabatan", key: "jabatan", width: 14 },
  ];
  petunjuk.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3C50E0" } };
  });
  petunjuk.addRows([
    { pangkat: "Manager", organisasi: "Wajib", posisi: "Kosongkan", jabatan: "Kosongkan" },
    { pangkat: "SPV", organisasi: "Wajib", posisi: "Wajib", jabatan: "Kosongkan" },
    { pangkat: "Koordinator", organisasi: "Wajib", posisi: "Wajib", jabatan: "Kosongkan" },
    { pangkat: "Staff", organisasi: "Wajib", posisi: "Wajib", jabatan: "Wajib" },
  ]);
  petunjuk.addRow([]);
  petunjuk.addRow(["Gelar Manager/SPV/Koordinator dibuat otomatis, mis. \"Manager Marketing\", \"SPV Customer Service\"."]);

  const buffer = await wb.xlsx.writeBuffer();

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Template_Import_Karyawan.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
