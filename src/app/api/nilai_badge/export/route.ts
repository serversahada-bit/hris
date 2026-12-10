import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getUserDenganAkses } from "@/lib/auth";
import {
  KELOMPOK,
  KELOMPOK_LABEL,
  KOMPONEN,
  KOMPONEN_LABEL,
  formatAngka,
  isPeriode,
  labelPeriode,
  skemaKaryawan,
  teksSumberBobot,
} from "@/lib/badgeKpi";
import {
  ensureBadgeKpiTables,
  getBarisPeriode,
  getPengaturanAktif,
  getPengaturanPeriode,
  statusPenilaian,
  type StatusPenilaian,
} from "@/lib/badgeKpiDb";

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7C3AED" } } as const;

const STATUS_LABEL: Record<StatusPenilaian, string> = {
  lengkap: "Lengkap",
  badge_lama: "Badge lama (tanpa nilai)",
  belum_lengkap: "Belum lengkap",
  belum_dinilai: "Belum dinilai",
};

function gayaHeader(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = HEADER_FILL;
  });
}

/** Rekap satu bulan: sheet nilai per karyawan + sheet ringkasan sebaran badge. */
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
    { header: "No", key: "no", width: 6 },
    { header: "ID Karyawan", key: "idKaryawan", width: 16 },
    { header: "Nama", key: "nama", width: 34 },
    { header: "Organisasi", key: "organisasi", width: 22 },
    { header: "Jabatan", key: "gelar", width: 30 },
    { header: "Pangkat", key: "pangkat", width: 13 },
    { header: "Status Karyawan", key: "statusKaryawan", width: 15 },
    { header: "Bobot Dari", key: "sumber", width: 28 },
    ...KOMPONEN.map((k) => ({ header: `Bobot ${KOMPONEN_LABEL[k]} (%)`, key: `bobot_${k}`, width: 14 })),
    ...KOMPONEN.map((k) => ({ header: KOMPONEN_LABEL[k], key: k, width: 12 })),
    { header: "Skor", key: "skor", width: 10 },
    { header: "Badge", key: "badge", width: 20 },
    { header: "Status Penilaian", key: "status", width: 24 },
    { header: "Notifikasi", key: "notif", width: 12 },
  ];
  gayaHeader(ws.getRow(1));
  baris.forEach((b, i) => {
    const skema = b.skema ?? skemaKaryawan(p, b.pangkat, b.organisasi);
    ws.addRow({
      pangkat: b.pangkat,
      sumber: teksSumberBobot(skema) + (b.skema ? "" : " (belum dikunci)"),
      ...Object.fromEntries(KOMPONEN.map((k) => [`bobot_${k}`, skema.bobot[k]])),
      no: i + 1,
      idKaryawan: b.idKaryawan,
      nama: b.nama,
      organisasi: b.organisasi,
      gelar: b.gelar,
      statusKaryawan: b.nonAktif ? "Non-Aktif" : "Aktif",
      ...b.nilai,
      skor: b.skor,
      badge: b.badge ?? "",
      status: STATUS_LABEL[statusPenilaian(b)],
      notif: b.notif ? "Terkirim" : "",
    });
  });
  ws.getColumn("skor").numFmt = "0.00";
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];

  // Ringkasan: badge urut sesuai pengaturan, badge lain (mis. nama lama) setelahnya.
  const ringkas = wb.addWorksheet("Ringkasan");
  ringkas.columns = [
    { header: "Badge / Status", key: "nama", width: 30 },
    { header: "Jumlah", key: "jumlah", width: 10 },
    ...KELOMPOK.map((g) => ({ header: `Skor min ${KELOMPOK_LABEL[g]}`, key: g, width: 16 })),
  ];
  gayaHeader(ringkas.getRow(1));
  const jumlahBadge = new Map<string, { nama: string; jumlah: number }>();
  const jumlahStatus: Record<StatusPenilaian, number> = { lengkap: 0, badge_lama: 0, belum_lengkap: 0, belum_dinilai: 0 };
  for (const b of baris) {
    jumlahStatus[statusPenilaian(b)]++;
    if (!b.badge) continue;
    const key = b.badge.trim().toLowerCase();
    const item = jumlahBadge.get(key) ?? { nama: b.badge.trim(), jumlah: 0 };
    item.jumlah++;
    jumlahBadge.set(key, item);
  }
  p.tingkat.forEach((t, i) => {
    const key = t.nama.toLowerCase();
    ringkas.addRow({
      nama: t.nama,
      jumlah: jumlahBadge.get(key)?.jumlah ?? 0,
      ...Object.fromEntries(KELOMPOK.map((g) => [g, p.batas[g][i]])),
    });
    jumlahBadge.delete(key);
  });
  for (const item of jumlahBadge.values()) ringkas.addRow({ nama: `${item.nama} (di luar pengaturan)`, jumlah: item.jumlah });
  ringkas.addRow({});
  for (const s of ["belum_lengkap", "belum_dinilai"] as const) ringkas.addRow({ nama: STATUS_LABEL[s], jumlah: jumlahStatus[s] });
  ringkas.addRow({ nama: "Total karyawan", jumlah: baris.length });
  ringkas.addRow({});
  ringkas.addRow({ nama: `Periode: ${labelPeriode(periode)}${pPeriode ? "" : " (pengaturan belum terkunci)"}` });
  ringkas.addRow({ nama: "Nilai maksimum: " + KOMPONEN.map((k) => `${KOMPONEN_LABEL[k]} ${formatAngka(p.maks[k])}`).join(", ") });
  ringkas.addRow({ nama: "Bobot tiap karyawan ada di sheet Nilai Badge (mengikuti Organisasi & Pangkat)." });

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Rekap_Nilai_Badge_${periode}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
