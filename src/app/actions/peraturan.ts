"use server";

import { getUserDenganAkses } from "@/lib/auth";
import db from "@/lib/db";
import { revalidatePath } from "next/cache";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { MAX_PDF_BYTES, isPdfBuffer, isPdfExtension, stampedFilename } from "@/lib/uploads";
import { PERATURAN_UPLOAD_DIR } from "@/lib/peraturanUploads";
import { KARYAWAN_WAJIB_BACA_PERATURAN_SQL, ensurePeraturanTables, formatTerbitLabel, jadwalTerbitWib } from "@/lib/peraturanDb";
import { nowWibDb } from "@/lib/pengumumanDb";
import { cekAdaPenerima, getPenerimaIds, hapusSasaran, parseSasaran, selisih, simpanSasaran } from "@/lib/sasaran";
import { kirimPushPeraturanKePenerimaBaru } from "@/lib/peraturanPush";
import { PushBroadcastError } from "@/lib/push";
import { gelarSql } from "@/lib/pangkat";

const UPLOAD_DIR_FS = PERATURAN_UPLOAD_DIR;

/** Null kalau belum login atau tidak punya akses menu peraturan_perusahaan. */
async function getCurrentAdminId() {
  const user = await getUserDenganAkses("peraturan_perusahaan");
  return user?.id ?? null;
}

export async function uploadPeraturan(formData: FormData) {
  const adminId = await getCurrentAdminId();
  if (!adminId) {
    return { error: "Sesi tidak valid. Silakan login ulang." };
  }

  let judul = String(formData.get("judul") ?? "").trim();
  if (!judul) judul = "Aturan Perusahaan";

  const file = formData.get("pdf");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "File PDF wajib diunggah." };
  }

  if (file.size > MAX_PDF_BYTES) {
    return { error: "Ukuran file terlalu besar. Maks 20MB." };
  }

  const originalName = file.name || "dokumen.pdf";
  if (!isPdfExtension(originalName)) {
    return { error: "File harus PDF." };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!isPdfBuffer(buffer)) {
    return { error: "File terdeteksi bukan PDF yang valid." };
  }

  const parsed = parseSasaran(formData);
  if ("error" in parsed) return { error: parsed.error };
  try {
    await ensurePeraturanTables();
    const errorPenerima = await cekAdaPenerima(parsed.sasaran);
    if (errorPenerima) return { error: errorPenerima };
  } catch (error) {
    console.error("Failed to check sasaran peraturan:", error);
    return { error: "Gagal memeriksa sasaran penerima. Coba lagi." };
  }

  const newName = stampedFilename(originalName, ".pdf");

  try {
    await mkdir(UPLOAD_DIR_FS, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR_FS, newName), buffer);

    // Ikut batch terbit jam 15:00 WIB, sama seperti dokumen dari pengajuan karyawan.
    const terbitAt = jadwalTerbitWib();
    const [insert] = await db.query(
      "INSERT INTO peraturan_perusahaan (judul, file, uploaded_by, terbit_at) VALUES (?, ?, ?, ?)",
      [judul, newName, adminId, terbitAt]
    );
    await simpanSasaran("peraturan", (insert as { insertId: number }).insertId, parsed.sasaran);

    revalidatePath("/peraturan_perusahaan");
    return { success: true, terbitLabel: formatTerbitLabel(terbitAt) };
  } catch (error) {
    console.error("Failed to upload peraturan perusahaan:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal simpan file: ${message}` };
  }
}

export async function deletePeraturan(formData: FormData) {
  const adminId = await getCurrentAdminId();
  if (!adminId) {
    return { error: "Sesi tidak valid. Silakan login ulang." };
  }

  const id = Number(formData.get("id"));
  if (!id || id <= 0) {
    return { error: "ID tidak valid." };
  }

  try {
    const [rows] = await db.query(
      "SELECT file FROM peraturan_perusahaan WHERE id = ? LIMIT 1",
      [id]
    );
    const list = rows as { file: string }[];
    const file = list[0]?.file ?? "";

    if (file) {
      try {
        await unlink(path.join(UPLOAD_DIR_FS, file));
      } catch {
        // file might already be missing on disk; ignore
      }
    }

    await db.query("DELETE FROM peraturan_perusahaan WHERE id = ?", [id]);
    await db.query("DELETE FROM peraturan_perusahaan_baca WHERE peraturan_id = ?", [id]);
    await hapusSasaran("peraturan", id);

    revalidatePath("/peraturan_perusahaan");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete peraturan perusahaan:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal menghapus dokumen: ${message}` };
  }
}

/**
 * Ubah sasaran dokumen (juga setelah terbit). Status baca tidak di-reset. Kalau dokumen sudah terbit dan
 * sudah di-push, karyawan yang baru masuk sasaran langsung dikirimi notifikasi.
 */
export async function ubahSasaranPeraturan(formData: FormData): Promise<{ error?: string; success?: boolean; message?: string; pushWarning?: string }> {
  const adminId = await getCurrentAdminId();
  if (!adminId) {
    return { error: "Sesi tidak valid. Silakan login ulang." };
  }

  const id = Number(formData.get("id"));
  if (!id || id <= 0) return { error: "ID tidak valid." };
  const parsed = parseSasaran(formData);
  if ("error" in parsed) return { error: parsed.error };

  let judul = "";
  let penerimaBaru = new Set<number>();
  try {
    await ensurePeraturanTables();
    const errorPenerima = await cekAdaPenerima(parsed.sasaran);
    if (errorPenerima) return { error: errorPenerima };

    const [rows] = await db.query(
      `SELECT judul, file, (terbit_at IS NOT NULL AND terbit_at <= ? AND push_terkirim_at IS NOT NULL) AS sudah_push
       FROM peraturan_perusahaan WHERE id = ? LIMIT 1`,
      [nowWibDb(), id]
    );
    const doc = (rows as { judul: string | null; file: string; sudah_push: number }[])[0];
    if (!doc) return { error: "Dokumen tidak ditemukan." };
    judul = doc.judul || doc.file;

    const penerimaLama = await getPenerimaIds("peraturan", id);
    await simpanSasaran("peraturan", id, parsed.sasaran);
    if (Number(doc.sudah_push)) {
      penerimaBaru = selisih(await getPenerimaIds("peraturan", id), penerimaLama);
    }
    revalidatePath("/peraturan_perusahaan");
  } catch (error) {
    console.error("Failed to update sasaran peraturan:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal menyimpan sasaran: ${message}` };
  }

  if (penerimaBaru.size === 0) return { success: true, message: "Sasaran dokumen diperbarui." };
  try {
    await kirimPushPeraturanKePenerimaBaru(judul, penerimaBaru);
    return { success: true, message: `Sasaran diperbarui. Notifikasi dikirim ke ${penerimaBaru.size} karyawan yang baru ditambahkan.` };
  } catch (error) {
    console.error("[Peraturan] Gagal push ke penerima baru:", error);
    const message = error instanceof PushBroadcastError ? error.message : "Gagal mengirim notifikasi.";
    return { success: true, pushWarning: `Sasaran diperbarui, tapi notifikasi ke karyawan yang baru ditambahkan tidak terkirim. ${message}` };
  }
}

export type StatusBacaPeraturanKaryawan = { nama: string; jabatan: string | null; divisi: string | null; dibacaAt: string | null };

// Daftar karyawan yang wajib membaca dokumen yang sudah terbit, dipisah sudah/belum klik "Saya sudah membaca" di Great.
export async function getStatusBacaPeraturan(id: number) {
  const adminId = await getCurrentAdminId();
  if (!adminId) {
    return { error: "Sesi tidak valid. Silakan login ulang." };
  }

  try {
    await ensurePeraturanTables();
    const [rows] = await db.query(
      `SELECT k.nama, ${gelarSql("k")} AS jabatan, k.organisasi, DATE_FORMAT(b.dibaca_at, '%d/%m/%Y %H:%i') AS dibaca_at
       FROM peraturan_perusahaan p
       JOIN karyawan k ON ${KARYAWAN_WAJIB_BACA_PERATURAN_SQL}
       LEFT JOIN peraturan_perusahaan_baca b ON b.peraturan_id = p.id AND b.karyawan_id = k.id
       WHERE p.id = ? AND p.terbit_at IS NOT NULL AND p.terbit_at <= ?
       ORDER BY k.nama ASC`,
      [id, nowWibDb()]
    );
    const list: StatusBacaPeraturanKaryawan[] = (
      rows as { nama: string | null; jabatan: string | null; organisasi: string | null; dibaca_at: string | null }[]
    ).map((row) => ({
      nama: row.nama || "-",
      jabatan: row.jabatan,
      divisi: row.organisasi,
      dibacaAt: row.dibaca_at,
    }));
    return {
      sudah: list.filter((row) => row.dibacaAt),
      belum: list.filter((row) => !row.dibacaAt),
    };
  } catch (error) {
    console.error("Failed to fetch status baca peraturan:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Gagal memuat status baca: ${message}` };
  }
}
