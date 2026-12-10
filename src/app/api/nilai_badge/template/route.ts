import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getUserDenganAkses } from "@/lib/auth";
import {
  KELOMPOK,
  KOMPONEN,
  KOMPONEN_LABEL,
  formatAngka,
  isPeriode,
  labelPeriode,
  skemaKaryawan,
  teksBobot,
  teksSumberBobot,
} from "@/lib/badgeKpi";
import { ensureBadgeKpiTables, getBarisPeriode, getPengaturanAktif, getPengaturanPeriode } from "@/lib/badgeKpiDb";

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7C3AED" } } as const;

/** Template import berisi daftar penilaian bulan itu beserta nilai yang sudah ada. */
export async function GET(request: NextRequest) {
  if (!(await getUserDenganAkses("nilai_badge"))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const periode = request.nextUrl.searchParams.get("periode") ?? "";
  if (!isPeriode(periode)) return NextResponse.json({ message: "Periode tidak valid" }, { status: 400 });

  await ensureBadgeKpiTables();
  const [baris, pPeriode] = await Promise.all([getBarisPeriode(periode), getPengaturanPeriode(periode)]);
  const p = pPeriode ?? (await getPengaturanAktif());

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Nilai Badge");
  ws.columns = [
    { header: "ID Sistem", key: "id", width: 11 },
    { header: "ID Karyawan", key: "idKaryawan", width: 16 },
    { header: "Nama", key: "nama", width: 34 },
    { header: "Jabatan", key: "gelar", width: 30 },
    { header: "Bobot K/M/P", key: "bobot", width: 14 },
    { header: "Bobot Dari", key: "sumber", width: 28 },
    ...KOMPONEN.map((k) => ({ header: `${KOMPONEN_LABEL[k]} (maks ${formatAngka(p.maks[k])})`, key: k, width: 20 })),
  ];
  ws.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = HEADER_FILL;
  });
  for (const b of baris) {
    const skema = b.skema ?? skemaKaryawan(p, b.pangkat, b.organisasi);
    ws.addRow({
      id: b.id,
      idKaryawan: b.idKaryawan,
      nama: b.nama,
      gelar: b.gelar,
      bobot: teksBobot(skema.bobot),
      sumber: teksSumberBobot(skema),
      ...b.nilai,
    });
  }
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];

  const petunjuk = wb.addWorksheet("Petunjuk");
  petunjuk.getColumn(1).width = 110;
  [
    `Penilaian ${labelPeriode(periode)}. Pilih bulan yang sama di menu Nilai Badge saat import.`,
    "Hanya sheet pertama yang dibaca. Jangan ubah judul kolom.",
    "Karyawan dicocokkan memakai ID Sistem; kalau ID Sistem kosong, memakai ID Karyawan. Nama, Jabatan & Bobot hanya keterangan.",
    "Isi Kinerja, Marketing, Perilaku dengan angka mulai 0 (boleh sampai 4 angka desimal; skor dihitung dari angka lengkap lalu dibulatkan 2 desimal). Nilai = Nilai Maks berarti 100%; boleh lebih dari Nilai Maks (pencapaian di atas 100%), sehingga skor bisa lebih dari 100.",
    "Sel kosong = nilai lama tidak diubah. Untuk menghapus nilai, gunakan tabel di menu Nilai Badge.",
    "Bobot tiap karyawan mengikuti Organisasi & Pangkatnya (kolom Bobot K/M/P = Kinerja/Marketing/Perilaku). Komponen berbobot 0 tidak wajib diisi.",
    "Badge dihitung otomatis setelah nilainya lengkap. Baris yang salah akan ditandai di pratinjau dan tidak disimpan.",
    "",
    "Nilai maksimum: " + KOMPONEN.map((k) => `${KOMPONEN_LABEL[k]} ${formatAngka(p.maks[k])}`).join(", "),
    "Skor minimal badge per pangkat (Lainnya = pangkat kosong / di luar daftar):",
    ...p.tingkat.map((t, i) => `- ${t.nama}: ` + KELOMPOK.map((g) => `${g} ≥ ${formatAngka(p.batas[g][i])}`).join(", ")),
  ].forEach((teks) => petunjuk.addRow([teks]));

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Template_Nilai_Badge_${periode}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
