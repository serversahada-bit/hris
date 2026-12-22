import { requireMenu } from "@/lib/auth";
import db from "@/lib/db";
import { addDaysYmd, normalizeYmd, todayYmd } from "@/lib/timezone";
import { ensureUcapanUltahTables, UCAPAN_MAX, type StatusLogUcapan } from "@/lib/ucapanUltahDb";
import { JAM_KIRIM_DEFAULT, normalisasiJamKirim } from "@/lib/ucapanUltahJam";
import { ulangTahunPada } from "@/lib/ulangTahun";
import UcapanUltahClient from "./UcapanUltahClient";

export const metadata = {
  title: "Ucapan Ultah Otomatis - Great HRD Workspace",
  description: "Karyawan yang otomatis mengucapkan selamat ulang tahun di Great.",
};

export const revalidate = 0;

/** Berapa hari ke depan yang ditampilkan di daftar "Ulang tahun mendatang". */
const HARI_MENDATANG = 30;
const BATAS_RIWAYAT = 200;

export type PengirimItem = {
  id: number;
  karyawanId: number;
  nama: string;
  jabatan: string;
  komentar: string;
  /** HH:MM WIB */
  jamKirim: string;
  isAktif: boolean;
  /** Karyawan pengirim sudah Non-Aktif / terhapus: ucapannya otomatis berhenti. */
  karyawanNonAktif: boolean;
};

export type KaryawanOption = { id: number; nama: string; jabatan: string };

export type UltahItem = { id: number; nama: string; jabatan: string; tanggal: string; hariLagi: number };

export type RiwayatItem = {
  id: number;
  tanggal: string;
  /** Jam diproses (HH:MM WIB): jam terkirim / jam dilewati. */
  jam: string;
  pengirim: string;
  penerima: string;
  komentar: string;
  status: StatusLogUcapan;
  keterangan: string;
};

type KaryawanRow = { id: number; nama: string; jabatan: string | null; tanggal_lahir: string | null };

export default async function UcapanUltahPage() {
  await requireMenu("ucapan_ultah");

  const hariIni = todayYmd();
  let pengirim: PengirimItem[] = [];
  let karyawan: KaryawanOption[] = [];
  const mendatang: UltahItem[] = [];
  let riwayat: RiwayatItem[] = [];
  let gagalMuat = false;

  try {
    await ensureUcapanUltahTables();

    const [pengirimRows] = await db.query(
      `SELECT o.id, o.karyawan_id, o.komentar, o.jam_kirim, o.is_aktif, k.nama, k.jabatan, k.status_karyawan
       FROM ucapan_ultah_otomatis o
       LEFT JOIN karyawan k ON k.id = o.karyawan_id
       ORDER BY o.is_aktif DESC, o.jam_kirim ASC, k.nama ASC`
    );
    pengirim = (
      pengirimRows as {
        id: number;
        karyawan_id: number;
        komentar: string;
        jam_kirim: string | null;
        is_aktif: number;
        nama: string | null;
        jabatan: string | null;
        status_karyawan: string | null;
      }[]
    ).map((row) => ({
      id: row.id,
      karyawanId: row.karyawan_id,
      nama: row.nama ?? `Karyawan #${row.karyawan_id} (terhapus)`,
      jabatan: row.jabatan ?? "",
      komentar: row.komentar,
      jamKirim: normalisasiJamKirim(row.jam_kirim) ?? JAM_KIRIM_DEFAULT,
      isAktif: Boolean(row.is_aktif),
      karyawanNonAktif: row.nama === null || row.status_karyawan === "Non-Aktif" || row.status_karyawan === null,
    }));

    const [karyawanRows] = await db.query(
      `SELECT id, nama, jabatan, tanggal_lahir FROM karyawan WHERE status_karyawan != 'Non-Aktif' ORDER BY nama ASC`
    );
    const aktif = karyawanRows as KaryawanRow[];
    karyawan = aktif.map((row) => ({ id: row.id, nama: row.nama, jabatan: row.jabatan ?? "" }));

    for (let i = 0; i <= HARI_MENDATANG; i++) {
      const tanggal = addDaysYmd(hariIni, i);
      for (const row of aktif) {
        if (ulangTahunPada(row.tanggal_lahir, tanggal)) {
          mendatang.push({ id: row.id, nama: row.nama, jabatan: row.jabatan ?? "", tanggal, hariLagi: i });
        }
      }
    }

    const [riwayatRows] = await db.query(
      `SELECT l.id, l.tanggal, DATE_FORMAT(l.created_at, '%H:%i') AS jam, l.komentar, l.status, l.keterangan, kp.nama AS pengirim, kr.nama AS penerima
       FROM ucapan_ultah_otomatis_log l
       LEFT JOIN karyawan kp ON kp.id = l.pengirim_id
       LEFT JOIN karyawan kr ON kr.id = l.penerima_id
       WHERE l.status <> 'proses'
       ORDER BY l.tanggal DESC, l.id DESC
       LIMIT ${BATAS_RIWAYAT}`
    );
    riwayat = (
      riwayatRows as {
        id: number;
        tanggal: unknown;
        jam: string | null;
        komentar: string | null;
        status: StatusLogUcapan;
        keterangan: string | null;
        pengirim: string | null;
        penerima: string | null;
      }[]
    ).map((row) => ({
      id: row.id,
      tanggal: normalizeYmd(row.tanggal) ?? "",
      jam: row.jam ?? "",
      pengirim: row.pengirim ?? "-",
      penerima: row.penerima ?? "-",
      komentar: row.komentar ?? "",
      status: row.status,
      keterangan: row.keterangan ?? "",
    }));
  } catch (error) {
    console.error("Failed to load ucapan ultah otomatis:", error);
    gagalMuat = true;
  }

  return (
    <UcapanUltahClient
      pengirim={pengirim}
      karyawan={karyawan}
      mendatang={mendatang}
      riwayat={riwayat}
      gagalMuat={gagalMuat}
      cronSiap={Boolean(process.env.CRON_SECRET)}
      jamDefault={JAM_KIRIM_DEFAULT}
      ucapanMax={UCAPAN_MAX}
    />
  );
}
