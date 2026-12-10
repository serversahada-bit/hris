"use server";

import { revalidatePath } from "next/cache";
import db from "@/lib/db";
import { getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import { JENIS_LABEL, PANJANG_MAKS, ensureMasterDataTables, getDaftarMaster, isJenisMaster, adaDiDaftar } from "@/lib/masterData";
import { PANGKAT_LIST, normalisasiPangkat } from "@/lib/pangkat";
import { ensureSasaranTable, gantiNilaiSasaran } from "@/lib/sasaran";
import { gantiNamaOrganisasiBadge } from "@/lib/badgeKpiDb";

type Hasil = { success?: boolean; error?: string; message?: string };

function refresh() {
  revalidatePath("/master_data");
  revalidatePath("/karyawan");
  revalidatePath("/dashboard");
  revalidatePath("/hr_struktur");
  revalidatePath("/nilai_badge/pengaturan");
}

function bersihkan(value: FormDataEntryValue | null) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export async function tambahItemMaster(formData: FormData): Promise<Hasil> {
  if (!(await getUserDenganAkses("master_data"))) return { error: PESAN_TANPA_AKSES };
  const jenis = String(formData.get("jenis") ?? "");
  const nama = bersihkan(formData.get("nama"));
  if (!isJenisMaster(jenis)) return { error: "Jenis data tidak valid." };
  if (!nama) return { error: `Nama ${JENIS_LABEL[jenis]} wajib diisi.` };
  if (nama.length > PANJANG_MAKS[jenis]) return { error: `Nama ${JENIS_LABEL[jenis]} maksimal ${PANJANG_MAKS[jenis]} karakter.` };

  try {
    await ensureMasterDataTables();
    if (adaDiDaftar(await getDaftarMaster(jenis), nama)) {
      return { error: `"${nama}" sudah ada di daftar ${JENIS_LABEL[jenis]}.` };
    }
    await db.query("INSERT INTO master_data (jenis, nama) VALUES (?, ?)", [jenis, nama]);
    refresh();
    return { success: true, message: `"${nama}" ditambahkan ke daftar ${JENIS_LABEL[jenis]}.` };
  } catch (error) {
    console.error("Gagal menambah master data:", error);
    return { error: "Gagal menyimpan. Coba lagi." };
  }
}

/**
 * Ganti nama item daftar. Semua karyawan yang memakai nama lama ikut diganti.
 * Kalau nama baru sudah ada di daftar, kedua item digabung.
 */
export async function ubahItemMaster(formData: FormData): Promise<Hasil> {
  if (!(await getUserDenganAkses("master_data"))) return { error: PESAN_TANPA_AKSES };
  const id = Number(formData.get("id"));
  const nama = bersihkan(formData.get("nama"));
  if (!id) return { error: "Item tidak ditemukan." };

  const conn = await db.getConnection();
  try {
    await ensureMasterDataTables();
    await ensureSasaranTable();
    const [rows] = await conn.query("SELECT id, jenis, nama FROM master_data WHERE id = ? LIMIT 1", [id]);
    const item = (rows as { id: number; jenis: string; nama: string }[])[0];
    if (!item || !isJenisMaster(item.jenis)) return { error: "Item tidak ditemukan." };
    const jenis = item.jenis;
    if (!nama) return { error: `Nama ${JENIS_LABEL[jenis]} wajib diisi.` };
    if (nama.length > PANJANG_MAKS[jenis]) return { error: `Nama ${JENIS_LABEL[jenis]} maksimal ${PANJANG_MAKS[jenis]} karakter.` };
    if (nama === item.nama) return { success: true, message: "Tidak ada perubahan." };

    await conn.beginTransaction();
    const [lain] = await conn.query(
      "SELECT id FROM master_data WHERE jenis = ? AND nama = ? AND id <> ? LIMIT 1",
      [jenis, nama, id]
    );
    const digabung = (lain as unknown[]).length > 0;
    if (digabung) {
      await conn.query("DELETE FROM master_data WHERE id = ?", [id]);
    } else {
      await conn.query("UPDATE master_data SET nama = ? WHERE id = ?", [nama, id]);
    }
    // Kolom karyawan bernama sama dengan jenis (organisasi / posisi); nilainya dari daftar tetap, bukan input user.
    const [hasil] = await conn.query(`UPDATE karyawan SET \`${jenis}\` = ? WHERE TRIM(\`${jenis}\`) = ?`, [nama, item.nama]);
    // Sasaran Pengumuman HC / Peraturan yang memakai nama lama ikut diganti.
    await gantiNilaiSasaran(jenis, item.nama, nama, conn);
    // Bobot khusus organisasi di Pengaturan Badge ikut pindah ke nama baru.
    if (jenis === "organisasi") await gantiNamaOrganisasiBadge(item.nama, nama, conn);
    await conn.commit();

    const jumlah = (hasil as { affectedRows?: number }).affectedRows ?? 0;
    refresh();
    return {
      success: true,
      message: `${digabung ? "Digabung ke" : "Diganti menjadi"} "${nama}". ${jumlah} data karyawan ikut diperbarui.`,
    };
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error("Gagal mengubah master data:", error);
    return { error: "Gagal menyimpan. Coba lagi." };
  } finally {
    conn.release();
  }
}

/** Hapus dari daftar saja; data karyawan yang sudah memakainya tidak berubah. */
export async function hapusItemMaster(formData: FormData): Promise<Hasil> {
  if (!(await getUserDenganAkses("master_data"))) return { error: PESAN_TANPA_AKSES };
  const id = Number(formData.get("id"));
  if (!id) return { error: "Item tidak ditemukan." };
  try {
    await ensureMasterDataTables();
    await db.query("DELETE FROM master_data WHERE id = ?", [id]);
    refresh();
    return { success: true, message: "Dihapus dari daftar. Data karyawan tidak berubah." };
  } catch (error) {
    console.error("Gagal menghapus master data:", error);
    return { error: "Gagal menghapus. Coba lagi." };
  }
}

/**
 * Rapikan data karyawan: ganti nilai yang belum ada di daftar (mis. "Divisi IT") menjadi salah satu item daftar.
 * Berlaku untuk Organisasi, Posisi, dan Pangkat.
 */
export async function gantiNilaiKaryawan(formData: FormData): Promise<Hasil> {
  if (!(await getUserDenganAkses("master_data"))) return { error: PESAN_TANPA_AKSES };
  const jenis = String(formData.get("jenis") ?? "");
  const dari = String(formData.get("dari") ?? "").trim();
  const ke = bersihkan(formData.get("ke"));
  if (!dari || !ke) return { error: "Pilih nilai pengganti." };

  try {
    let kolom: "organisasi" | "posisi" | "pangkat";
    let nilaiBaru: string;
    if (jenis === "pangkat") {
      const p = normalisasiPangkat(ke);
      if (!p) return { error: `Pangkat harus salah satu dari: ${PANGKAT_LIST.join(", ")}.` };
      kolom = "pangkat";
      nilaiBaru = p;
    } else if (isJenisMaster(jenis)) {
      const daftar = await getDaftarMaster(jenis);
      const cocok = daftar.find((d) => d.toLowerCase() === ke.toLowerCase());
      if (!cocok) return { error: `"${ke}" belum ada di daftar ${JENIS_LABEL[jenis]}.` };
      kolom = jenis;
      nilaiBaru = cocok;
    } else {
      return { error: "Jenis data tidak valid." };
    }

    const [hasil] = await db.query(`UPDATE karyawan SET \`${kolom}\` = ? WHERE TRIM(\`${kolom}\`) = ?`, [nilaiBaru, dari]);
    const jumlah = (hasil as { affectedRows?: number }).affectedRows ?? 0;
    refresh();
    return { success: true, message: `${jumlah} data karyawan diganti dari "${dari}" menjadi "${nilaiBaru}".` };
  } catch (error) {
    console.error("Gagal mengganti nilai karyawan:", error);
    return { error: "Gagal menyimpan. Coba lagi." };
  }
}
