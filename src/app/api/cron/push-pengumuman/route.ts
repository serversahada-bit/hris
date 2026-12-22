import { NextRequest, NextResponse } from "next/server";
import { ensurePengumumanTable } from "@/lib/pengumumanDb";
import { kirimPushPengumumanPenting } from "@/lib/pengumumanPush";
import { ensurePeraturanTables } from "@/lib/peraturanDb";
import { kirimPushPeraturanTerbit } from "@/lib/peraturanPush";
import { kirimUcapanUltahOtomatis, type HasilUcapanOtomatis } from "@/lib/ucapanUltahDb";

// Dipanggil Scheduled Task Coolify tiap 5 menit, dengan header `Authorization: Bearer <CRON_SECRET>`.
// Mengirim push pengumuman penting yang tgl_notifikasi-nya (WIB) sudah tiba, satu push untuk
// dokumen Peraturan Perusahaan yang baru terbit (batch jam 15:00), dan ucapan ulang tahun otomatis
// (mulai jam 05:00 WIB); aman dipanggil berulang.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET belum diset di server." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Ucapan ulang tahun otomatis (mulai 05:00 WIB) diproses terpisah: kalau gagal, push pengumuman tetap jalan.
  let ultah: HasilUcapanOtomatis | { error: string };
  try {
    ultah = await kirimUcapanUltahOtomatis();
  } catch (error) {
    console.error("[Cron] Gagal memproses ucapan ulang tahun otomatis:", error);
    ultah = { error: "Gagal memproses ucapan ulang tahun otomatis." };
  }

  try {
    await ensurePengumumanTable();
    const hasil = await kirimPushPengumumanPenting();
    await ensurePeraturanTables();
    const peraturan = await kirimPushPeraturanTerbit();
    return NextResponse.json({ success: true, hasil, peraturan, ultah });
  } catch (error) {
    console.error("[Cron] Gagal memproses push pengumuman:", error);
    return NextResponse.json({ error: "Gagal memproses push pengumuman.", ultah }, { status: 500 });
  }
}
