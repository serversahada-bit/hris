import db from "./db";
import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { PANGKAT_LIST, normalisasiPangkat } from "./pangkat";
import { getDaftarMaster } from "./masterData";
import { sendPushPerPerangkat, type PushPayload } from "./push";
import {
  JENIS_SASARAN,
  LABEL_SASARAN,
  PANJANG_MAKS_SASARAN,
  isSemua,
  karyawanCocok,
  sasaranKosong,
  type DataSasaranKaryawan,
  type JenisSasaran,
  type PilihanSasaran,
  type Sasaran,
  type TipeDokumen,
} from "./sasaranShared";

type Executor = typeof db | PoolConnection;

let ensured: Promise<void> | null = null;

/**
 * Tabel sasaran dipakai bersama Pengumuman HC (tipe 'pengumuman') & Peraturan Perusahaan (tipe 'peraturan').
 * Dokumen tanpa baris di tabel ini = untuk semua karyawan (termasuk semua dokumen lama).
 * Dibaca juga oleh absen-main (src/lib/sasaran.ts).
 */
export function ensureSasaranTable() {
  ensured ??= db
    .query(
      `CREATE TABLE IF NOT EXISTS sasaran_dokumen (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tipe VARCHAR(20) NOT NULL,
        dokumen_id INT NOT NULL,
        jenis VARCHAR(20) NOT NULL,
        nilai VARCHAR(${PANJANG_MAKS_SASARAN}) NOT NULL,
        UNIQUE KEY uniq_sasaran (tipe, dokumen_id, jenis, nilai),
        INDEX idx_dokumen (tipe, dokumen_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    )
    .then(() => undefined)
    .catch((error) => {
      ensured = null;
      throw error;
    });
  return ensured;
}

// Dibandingkan dengan collation eksplisit karena tabel karyawan & sasaran_dokumen bisa beda collation
// (mis. general_ci vs unicode_ci / 0900_ai_ci di MySQL 8) yang membuat MySQL menolak perbandingan.
const cmp = (expr: string) => `CONVERT(${expr} USING utf8mb4) COLLATE utf8mb4_general_ci`;

/** Nilai karyawan per kelompok. Manager tidak punya Posisi (nilai lama yang masih tersimpan diabaikan). */
function nilaiKaryawanSql(jenis: JenisSasaran, k: string) {
  if (jenis === "posisi") {
    return `(CASE WHEN LOWER(TRIM(COALESCE(${k}.pangkat, ''))) = 'manager' THEN '' ELSE TRIM(COALESCE(${k}.posisi, '')) END)`;
  }
  return `TRIM(${k}.${jenis})`;
}

/**
 * Kondisi SQL: karyawan `k` termasuk sasaran dokumen `p`. Sama dengan absen-main src/lib/sasaran.ts
 * (SASARAN_PENGUMUMAN_SQL / SASARAN_PERATURAN_SQL) — ubah keduanya bersamaan.
 */
export function sasaranCocokSql(tipe: TipeDokumen, p = "p", k = "k") {
  return JENIS_SASARAN.map(
    (jenis) => `(
      NOT EXISTS (SELECT 1 FROM sasaran_dokumen s WHERE s.tipe = '${tipe}' AND s.dokumen_id = ${p}.id AND s.jenis = '${jenis}')
      OR EXISTS (
        SELECT 1 FROM sasaran_dokumen s
        WHERE s.tipe = '${tipe}' AND s.dokumen_id = ${p}.id AND s.jenis = '${jenis}'
          AND ${cmp("s.nilai")} = ${cmp(nilaiKaryawanSql(jenis, k))}
      )
    )`
  ).join(" AND ");
}

export const KARYAWAN_AKTIF_SQL = `(k.status_karyawan IS NULL OR k.status_karyawan <> 'Non-Aktif')`;

/** Baca centang sasaran dari form (field sasaran_organisasi / sasaran_pangkat / sasaran_posisi, boleh berulang). */
export function parseSasaran(formData: FormData): { sasaran: Sasaran } | { error: string } {
  const sasaran = sasaranKosong();
  for (const jenis of JENIS_SASARAN) {
    const seen = new Set<string>();
    for (const raw of formData.getAll(`sasaran_${jenis}`)) {
      let nilai = String(raw ?? "").trim().replace(/\s+/g, " ");
      if (!nilai) continue;
      if (jenis === "pangkat") {
        const p = normalisasiPangkat(nilai);
        if (!p) return { error: `Pangkat harus salah satu dari: ${PANGKAT_LIST.join(", ")}.` };
        nilai = p;
      }
      if (nilai.length > PANJANG_MAKS_SASARAN) return { error: `${LABEL_SASARAN[jenis]} "${nilai}" terlalu panjang.` };
      const key = nilai.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      sasaran[jenis].push(nilai);
    }
  }
  return { sasaran };
}

export async function getSasaranMap(tipe: TipeDokumen): Promise<Map<number, Sasaran>> {
  await ensureSasaranTable();
  const [rows] = await db.query(
    "SELECT dokumen_id, jenis, nilai FROM sasaran_dokumen WHERE tipe = ? ORDER BY nilai ASC",
    [tipe]
  );
  const map = new Map<number, Sasaran>();
  for (const row of rows as { dokumen_id: number; jenis: string; nilai: string }[]) {
    if (!(JENIS_SASARAN as readonly string[]).includes(row.jenis)) continue;
    const s = map.get(row.dokumen_id) ?? sasaranKosong();
    s[row.jenis as JenisSasaran].push(row.nilai);
    map.set(row.dokumen_id, s);
  }
  return map;
}

export async function getSasaran(tipe: TipeDokumen, id: number, exec: Executor = db): Promise<Sasaran> {
  await ensureSasaranTable();
  const [rows] = await exec.query(
    "SELECT jenis, nilai FROM sasaran_dokumen WHERE tipe = ? AND dokumen_id = ? ORDER BY nilai ASC",
    [tipe, id]
  );
  const s = sasaranKosong();
  for (const row of rows as { jenis: string; nilai: string }[]) {
    if ((JENIS_SASARAN as readonly string[]).includes(row.jenis)) s[row.jenis as JenisSasaran].push(row.nilai);
  }
  return s;
}

export async function simpanSasaran(tipe: TipeDokumen, id: number, sasaran: Sasaran, exec: Executor = db) {
  await ensureSasaranTable();
  await exec.query("DELETE FROM sasaran_dokumen WHERE tipe = ? AND dokumen_id = ?", [tipe, id]);
  const values = JENIS_SASARAN.flatMap((jenis) => sasaran[jenis].map((nilai) => [tipe, id, jenis, nilai]));
  if (values.length > 0) {
    await exec.query("INSERT IGNORE INTO sasaran_dokumen (tipe, dokumen_id, jenis, nilai) VALUES ?", [values]);
  }
}

export async function hapusSasaran(tipe: TipeDokumen, id: number) {
  await ensureSasaranTable();
  await db.query("DELETE FROM sasaran_dokumen WHERE tipe = ? AND dokumen_id = ?", [tipe, id]);
}

/** Ganti nama item Master Data = sasaran yang memakai nama lama ikut diganti. */
export async function gantiNilaiSasaran(jenis: "organisasi" | "posisi", lama: string, baru: string, exec: Executor = db) {
  await ensureSasaranTable();
  // IGNORE: kalau dokumen sudah punya nilai baru (item digabung), baris lama tinggal dihapus.
  await exec.query("UPDATE IGNORE sasaran_dokumen SET nilai = ? WHERE jenis = ? AND nilai = ?", [baru, jenis, lama]);
  await exec.query("DELETE FROM sasaran_dokumen WHERE jenis = ? AND nilai = ?", [jenis, lama]);
}

export type KaryawanSasaran = DataSasaranKaryawan & { id: number; nama: string };

export async function getKaryawanAktifSasaran(): Promise<KaryawanSasaran[]> {
  const [rows] = await db.query(
    `SELECT k.id, k.nama, k.organisasi, k.pangkat, ${nilaiKaryawanSql("posisi", "k")} AS posisi
     FROM karyawan k WHERE ${KARYAWAN_AKTIF_SQL} ORDER BY k.nama ASC`
  );
  return (rows as KaryawanSasaran[]).map((r) => ({ ...r, nama: r.nama || "-" }));
}

export async function getPilihanSasaran(): Promise<PilihanSasaran> {
  const [organisasi, posisi, karyawan] = await Promise.all([
    getDaftarMaster("organisasi"),
    getDaftarMaster("posisi"),
    getKaryawanAktifSasaran(),
  ]);
  return {
    organisasi,
    pangkat: [...PANGKAT_LIST],
    posisi,
    karyawan: karyawan.map(({ nama, organisasi, pangkat, posisi }) => ({ nama, organisasi, pangkat, posisi })),
  };
}

/** Error kalau sasaran tidak menjaring satu pun karyawan aktif. */
export async function cekAdaPenerima(sasaran: Sasaran): Promise<string | null> {
  if (isSemua(sasaran)) return null;
  const karyawan = await getKaryawanAktifSasaran();
  if (karyawan.some((k) => karyawanCocok(sasaran, k))) return null;
  return "Tidak ada karyawan yang cocok dengan sasaran ini. Ubah centang Organisasi/Pangkat/Posisi.";
}

/** Id karyawan aktif yang termasuk sasaran dokumen saat ini. */
export async function getPenerimaIds(tipe: TipeDokumen, id: number): Promise<Set<number>> {
  await ensureSasaranTable();
  const table = tipe === "pengumuman" ? "pengumuman_hc" : "peraturan_perusahaan";
  const [rows] = await db.query(
    `SELECT k.id FROM ${table} p JOIN karyawan k ON ${KARYAWAN_AKTIF_SQL} AND ${sasaranCocokSql(tipe)} WHERE p.id = ?`,
    [id]
  );
  return new Set((rows as { id: number }[]).map((r) => r.id));
}

/**
 * Kirim push ke sasaran dokumen. Dokumen untuk Semua = ke semua perangkat (seperti dulu).
 * `hanyaUntuk`: batasi ke karyawan tertentu (mis. yang baru masuk sasaran setelah diubah).
 * Melempar PushBroadcastError seperti sendPushBroadcast.
 */
export async function kirimPushSasaran(tipe: TipeDokumen, id: number, payload: PushPayload, hanyaUntuk?: Set<number>) {
  const sasaran = await getSasaran(tipe, id);
  const penerima = isSemua(sasaran) ? null : await getPenerimaIds(tipe, id);
  return sendPushPerPerangkat(
    (karyawanId) => {
      if (hanyaUntuk && (karyawanId === null || !hanyaUntuk.has(karyawanId))) return null;
      if (penerima && (karyawanId === null || !penerima.has(karyawanId))) return null;
      return payload;
    },
    "Belum ada karyawan sasaran yang mengaktifkan notifikasi di Great."
  );
}

export function selisih(baru: Set<number>, lama: Set<number>) {
  return new Set([...baru].filter((id) => !lama.has(id)));
}
