import "server-only";
import type { Pool, PoolConnection } from "mysql2/promise";
import db from "./db";
import { gelarSql } from "./pangkat";
import { normalizeYmd } from "./timezone";
import {
  hariDariYmd,
  hitungMasuk,
  hitungPulang,
  jadwalSama,
  keDetik,
  rentangTanggal,
  teksJadwal,
  type JadwalHari,
  type PolaShift,
  type ShiftMaster,
} from "./jadwalShift";

/*
 * Jadwal Shift (menu Jadwal Shift). Tabel (dibaca juga oleh absen-main src/lib/jadwalShift.ts):
 * - shift_master     : daftar shift (kode, nama, jam, warna). Libur = is_libur 1.
 * - shift_pola       : Shift Utama = pola mingguan; is_default 1 dipakai karyawan yang belum punya Shift Utama.
 * - shift_pola_hari  : shift per hari dalam pola (0 = Minggu ... 6 = Sabtu).
 * - shift_karyawan   : Shift Utama tiap karyawan.
 * - jadwal_shift     : jadwal khusus per karyawan per tanggal (jam disalin, tidak ikut berubah kalau shift_master diubah).
 * - jadwal_shift_log : riwayat perubahan (tanggal NULL = perubahan Shift Utama).
 * - presensi         : + jadwal_masuk, jadwal_pulang, nama_shift, menit_terlambat, status_pulang, menit_pulang_cepat.
 * Struktur & data awal sama dengan sql/jadwal_shift.sql.
 */

type Queryable = Pool | PoolConnection;
type Row = Record<string, unknown>;

export type PenggunaLog = { id: number; nama: string };

let ensured: Promise<void> | null = null;

export function ensureJadwalShiftTables() {
  ensured ??= migrate().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

const KOLOM_PRESENSI: [string, string][] = [
  ["jadwal_masuk", "TIME NULL DEFAULT NULL"],
  ["jadwal_pulang", "TIME NULL DEFAULT NULL"],
  ["nama_shift", "VARCHAR(60) NULL DEFAULT NULL"],
  ["menit_terlambat", "INT NULL DEFAULT NULL"],
  ["status_pulang", "VARCHAR(20) NULL DEFAULT NULL COMMENT 'Pulang Cepat / NULL'"],
  ["menit_pulang_cepat", "INT NULL DEFAULT NULL"],
];

async function migrate() {
  const [coll] = await db.query(
    "SELECT TABLE_COLLATION AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'karyawan'"
  );
  const collation = String((coll as { c: string | null }[])[0]?.c ?? "");
  const opsi = /^utf8mb4_[a-z0-9_]+$/.test(collation)
    ? `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}`
    : "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

  await db.query(`
    CREATE TABLE IF NOT EXISTS shift_master (
      id INT NOT NULL AUTO_INCREMENT,
      kode VARCHAR(10) NOT NULL,
      nama VARCHAR(60) NOT NULL,
      jam_masuk TIME NULL DEFAULT NULL,
      jam_pulang TIME NULL DEFAULT NULL,
      is_libur TINYINT(1) NOT NULL DEFAULT 0,
      warna VARCHAR(20) NOT NULL DEFAULT 'ungu',
      is_aktif TINYINT(1) NOT NULL DEFAULT 1,
      urutan INT NOT NULL DEFAULT 0,
      updated_by INT NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_kode (kode)
    ) ${opsi}
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS shift_pola (
      id INT NOT NULL AUTO_INCREMENT,
      nama VARCHAR(80) NOT NULL,
      keterangan VARCHAR(255) NULL DEFAULT NULL,
      is_default TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Dipakai karyawan yang belum punya Shift Utama',
      is_aktif TINYINT(1) NOT NULL DEFAULT 1,
      updated_by INT NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_nama (nama)
    ) ${opsi}
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS shift_pola_hari (
      pola_id INT NOT NULL,
      hari TINYINT NOT NULL COMMENT '0 = Minggu ... 6 = Sabtu',
      shift_id INT NOT NULL,
      PRIMARY KEY (pola_id, hari)
    ) ${opsi}
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS shift_karyawan (
      karyawan_id INT NOT NULL,
      pola_id INT NOT NULL,
      updated_by INT NULL DEFAULT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (karyawan_id),
      KEY idx_pola (pola_id)
    ) ${opsi}
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS jadwal_shift (
      id INT NOT NULL AUTO_INCREMENT,
      karyawan_id INT NOT NULL,
      tanggal DATE NOT NULL,
      shift_id INT NULL DEFAULT NULL COMMENT 'NULL = jam khusus tanpa shift dasar',
      kode VARCHAR(10) NOT NULL,
      nama_shift VARCHAR(60) NOT NULL,
      jam_masuk TIME NULL DEFAULT NULL,
      jam_pulang TIME NULL DEFAULT NULL,
      is_libur TINYINT(1) NOT NULL DEFAULT 0,
      sumber VARCHAR(20) NOT NULL DEFAULT 'manual',
      catatan VARCHAR(255) NULL DEFAULT NULL,
      updated_by INT NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_karyawan_tanggal (karyawan_id, tanggal),
      KEY idx_tanggal (tanggal)
    ) ${opsi}
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS jadwal_shift_log (
      id INT NOT NULL AUTO_INCREMENT,
      karyawan_id INT NOT NULL,
      tanggal DATE NULL DEFAULT NULL,
      sebelum VARCHAR(120) NULL DEFAULT NULL,
      sesudah VARCHAR(120) NULL DEFAULT NULL,
      sumber VARCHAR(20) NOT NULL,
      alasan VARCHAR(255) NULL DEFAULT NULL,
      hitung_ulang VARCHAR(255) NULL DEFAULT NULL COMMENT 'Perubahan status presensi akibat jadwal diubah',
      admin_id INT NULL DEFAULT NULL,
      admin_nama VARCHAR(100) NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_karyawan_tanggal (karyawan_id, tanggal),
      KEY idx_created (created_at)
    ) ${opsi}
  `);

  const [kolom] = await db.query(
    "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi'"
  );
  const ada = new Set((kolom as { name: string }[]).map((r) => r.name));
  const kurang = KOLOM_PRESENSI.filter(([nama]) => !ada.has(nama));
  if (kurang.length > 0) {
    await db.query(`ALTER TABLE presensi ${kurang.map(([nama, def]) => `ADD COLUMN ${nama} ${def}`).join(", ")}`);
  }

  await isiDataAwal();
}

/** Data awal, sama dengan bagian 7 sql/jadwal_shift.sql. Hanya jalan kalau shift_master masih kosong. */
async function isiDataAwal() {
  const [cek] = await db.query("SELECT COUNT(*) AS c FROM shift_master");
  if (Number((cek as Row[])[0]?.c) > 0) return;

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [cek2] = await conn.query("SELECT COUNT(*) AS c FROM shift_master FOR UPDATE");
    if (Number((cek2 as Row[])[0]?.c) > 0) {
      await conn.rollback();
      return;
    }

    await conn.query(
      `INSERT INTO shift_master (kode, nama, jam_masuk, jam_pulang, is_libur, warna, urutan) VALUES
        ('R', 'Reguler', '08:00:00', '16:15:00', 0, 'ungu', 1),
        ('RJ', 'Reguler Jumat', '08:00:00', '16:00:00', 0, 'biru', 2),
        ('RS', 'Reguler Sabtu', '08:00:00', '12:00:00', 0, 'hijau', 3),
        ('L', 'Libur', NULL, NULL, 1, 'abu', 99)`
    );
    const [mRows] = await conn.query("SELECT id, kode FROM shift_master");
    const idKode = new Map((mRows as Row[]).map((r) => [String(r.kode), Number(r.id)]));

    const [polaKantor] = await conn.query(
      "INSERT INTO shift_pola (nama, keterangan, is_default) VALUES ('Kantor Standar', 'Sen-Kam 08:00-16:15, Jum 08:00-16:00, Sab 08:00-12:00, Minggu libur', 1)"
    );
    const polaKantorId = Number((polaKantor as { insertId: number }).insertId);
    const kodeKantor = ["L", "R", "R", "R", "R", "RJ", "RS"];
    await conn.query("INSERT INTO shift_pola_hari (pola_id, hari, shift_id) VALUES ?", [
      kodeKantor.map((kode, hari) => [polaKantorId, hari, idKode.get(kode)]),
    ]);

    const [kRows] = await conn.query("SELECT id, jenis_jadwal, jam_jadwal_masuk, jam_jadwal_pulang FROM karyawan");
    const karyawan = (kRows as Row[]).map((r) => ({
      id: Number(r.id),
      jenis: String(r.jenis_jadwal ?? "").trim(),
      masuk: r.jam_jadwal_masuk ? String(r.jam_jadwal_masuk) : null,
      pulang: r.jam_jadwal_pulang ? String(r.jam_jadwal_pulang) : null,
    }));
    const pakaiKantor = (k: (typeof karyawan)[number]) => (k.jenis === "" || k.jenis === "Tetap") && (!k.masuk || k.masuk === "08:00:00");

    // Kombinasi jam jadwal lama selain jam kantor biasa → satu shift + satu pola "setiap hari".
    const kunciJam = (masuk: string | null, pulang: string | null) => `${masuk ?? "08:00:00"}|${pulang ?? ""}`;
    const kombinasi = [...new Set(karyawan.filter((k) => !pakaiKantor(k)).map((k) => kunciJam(k.masuk, k.pulang)))].sort();
    const warna = ["oranye", "pink", "tosca", "kuning", "merah", "biru"];
    const polaPerJam = new Map<string, number>();
    for (const [i, kunci] of kombinasi.entries()) {
      const [masuk, pulangRaw] = kunci.split("|");
      const pulang = pulangRaw || null;
      const nama = `Shift ${masuk.slice(0, 5)}${pulang ? `-${pulang.slice(0, 5)}` : ""}`;
      const [m] = await conn.query(
        "INSERT INTO shift_master (kode, nama, jam_masuk, jam_pulang, is_libur, warna, urutan) VALUES (?, ?, ?, ?, 0, ?, ?)",
        [`S${i + 1}`, nama, masuk, pulang, warna[i % warna.length], 11 + i]
      );
      const [p] = await conn.query("INSERT INTO shift_pola (nama, keterangan) VALUES (?, ?)", [
        nama,
        "Setiap hari (dibuat otomatis dari jam jadwal lama karyawan)",
      ]);
      const polaId = Number((p as { insertId: number }).insertId);
      const shiftId = Number((m as { insertId: number }).insertId);
      await conn.query("INSERT INTO shift_pola_hari (pola_id, hari, shift_id) VALUES ?", [[0, 1, 2, 3, 4, 5, 6].map((h) => [polaId, h, shiftId])]);
      polaPerJam.set(kunci, polaId);
    }

    if (karyawan.length > 0) {
      await conn.query("INSERT INTO shift_karyawan (karyawan_id, pola_id) VALUES ?", [
        karyawan.map((k) => [k.id, pakaiKantor(k) ? polaKantorId : polaPerJam.get(kunciJam(k.masuk, k.pulang))]),
      ]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback().catch(() => {});
    // Proses lain sudah mengisi lebih dulu (kode shift bentrok) → abaikan.
    if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
  } finally {
    conn.release();
  }
}

// ---- Baca master ----

const jamAtauNull = (v: unknown) => (keDetik(v) === null ? null : String(v));

function masterDariRow(r: Row): ShiftMaster {
  return {
    id: Number(r.id),
    kode: String(r.kode),
    nama: String(r.nama),
    masuk: jamAtauNull(r.jam_masuk),
    pulang: jamAtauNull(r.jam_pulang),
    libur: Boolean(Number(r.is_libur)),
    warna: String(r.warna || "abu"),
    aktif: Boolean(Number(r.is_aktif)),
    urutan: Number(r.urutan) || 0,
  };
}

export async function getMasterShift(q: Queryable = db): Promise<ShiftMaster[]> {
  const [rows] = await q.query(
    "SELECT id, kode, nama, jam_masuk, jam_pulang, is_libur, warna, is_aktif, urutan FROM shift_master ORDER BY is_libur, urutan, kode"
  );
  return (rows as Row[]).map(masterDariRow);
}

export async function getPolaShift(q: Queryable = db): Promise<PolaShift[]> {
  const [rows] = await q.query(
    `SELECT p.id, p.nama, p.keterangan, p.is_default, p.is_aktif,
            (SELECT COUNT(*) FROM shift_karyawan sk JOIN karyawan k ON k.id = sk.karyawan_id
              WHERE sk.pola_id = p.id AND (k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif')) AS jumlah
       FROM shift_pola p
      ORDER BY p.is_default DESC, p.nama`
  );
  const [hari] = await q.query("SELECT pola_id, hari, shift_id FROM shift_pola_hari");
  const perPola = new Map<number, Record<number, number | null>>();
  for (const h of hari as Row[]) {
    const id = Number(h.pola_id);
    const isi = perPola.get(id) ?? {};
    isi[Number(h.hari)] = Number(h.shift_id);
    perPola.set(id, isi);
  }
  return (rows as Row[]).map((r) => ({
    id: Number(r.id),
    nama: String(r.nama),
    keterangan: String(r.keterangan ?? ""),
    isDefault: Boolean(Number(r.is_default)),
    aktif: Boolean(Number(r.is_aktif)),
    hari: perPola.get(Number(r.id)) ?? {},
    jumlahKaryawan: Number(r.jumlah) || 0,
  }));
}

// ---- Penentuan jadwal ----

export const kunciJadwal = (karyawanId: number, ymd: string) => `${karyawanId}|${ymd}`;

type DataResolver = {
  master: Map<number, ShiftMaster>;
  pola: Map<number, PolaShift>;
  polaDefault: PolaShift | null;
  penugasan: Map<number, number>;
  jamLama: Map<number, { masuk: string | null; pulang: string | null }>;
};

async function muatResolver(karyawanIds: number[], q: Queryable = db): Promise<DataResolver> {
  const [master, pola] = await Promise.all([getMasterShift(q), getPolaShift(q)]);
  const penugasan = new Map<number, number>();
  const jamLama = new Map<number, { masuk: string | null; pulang: string | null }>();
  if (karyawanIds.length > 0) {
    const [sk] = await q.query("SELECT karyawan_id, pola_id FROM shift_karyawan WHERE karyawan_id IN (?)", [karyawanIds]);
    for (const r of sk as Row[]) penugasan.set(Number(r.karyawan_id), Number(r.pola_id));
    const [k] = await q.query("SELECT id, jam_jadwal_masuk, jam_jadwal_pulang FROM karyawan WHERE id IN (?)", [karyawanIds]);
    for (const r of k as Row[]) jamLama.set(Number(r.id), { masuk: jamAtauNull(r.jam_jadwal_masuk), pulang: jamAtauNull(r.jam_jadwal_pulang) });
  }
  return {
    master: new Map(master.map((m) => [m.id, m])),
    pola: new Map(pola.map((p) => [p.id, p])),
    polaDefault: pola.find((p) => p.isDefault) ?? null,
    penugasan,
    jamLama,
  };
}

function dariMaster(m: ShiftMaster, sumber: JadwalHari["sumber"]): JadwalHari {
  return {
    sumber,
    shiftId: m.id,
    kode: m.kode,
    nama: m.nama,
    masuk: m.libur ? null : m.masuk,
    pulang: m.libur ? null : m.pulang,
    libur: m.libur,
    khusus: false,
    warna: m.warna,
    catatan: null,
  };
}

function dariPola(r: DataResolver, polaId: number | undefined, hari: number, sumber: JadwalHari["sumber"]): JadwalHari | null {
  const pola = polaId ? r.pola.get(polaId) : undefined;
  const shiftId = pola?.hari[hari];
  const m = shiftId ? r.master.get(shiftId) : undefined;
  return m ? dariMaster(m, sumber) : null;
}

/** Jadwal dari Shift Utama (lapis 2) atau cadangan (lapis 3). Tidak melihat jadwal_shift. */
function jadwalUtama(r: DataResolver, karyawanId: number, ymd: string): JadwalHari {
  const hari = hariDariYmd(ymd);
  const utama = dariPola(r, r.penugasan.get(karyawanId), hari, "utama");
  if (utama) return utama;
  const lama = r.jamLama.get(karyawanId);
  if (lama?.masuk) {
    return { sumber: "default", shiftId: null, kode: "-", nama: "Jadwal Karyawan", masuk: lama.masuk, pulang: lama.pulang, libur: false, khusus: false, warna: "abu", catatan: null };
  }
  const bawaan = r.polaDefault ? dariPola(r, r.polaDefault.id, hari, "default") : null;
  return bawaan ?? { sumber: "default", shiftId: null, kode: "-", nama: "Default", masuk: "08:00:00", pulang: null, libur: false, khusus: false, warna: "abu", catatan: null };
}

function jadwalDariBaris(r: DataResolver, row: Row): JadwalHari {
  const shiftId = row.shift_id == null ? null : Number(row.shift_id);
  const m = shiftId ? r.master.get(shiftId) : undefined;
  const libur = Boolean(Number(row.is_libur));
  const masuk = libur ? null : jamAtauNull(row.jam_masuk);
  const pulang = libur ? null : jamAtauNull(row.jam_pulang);
  const khusus = !libur && (!m || keDetik(m.masuk) !== keDetik(masuk) || keDetik(m.pulang) !== keDetik(pulang));
  return {
    sumber: "tanggal",
    shiftId,
    kode: String(row.kode || m?.kode || "JK"),
    nama: String(row.nama_shift || m?.nama || "Jam Khusus"),
    masuk,
    pulang,
    libur,
    khusus,
    warna: m?.warna ?? "abu",
    catatan: row.catatan ? String(row.catatan) : null,
  };
}

/** Jadwal efektif tiap karyawan untuk setiap tanggal di rentang. Kunci peta: kunciJadwal(id, ymd). */
export async function getJadwalRentang(karyawanIds: number[], mulai: string, sampai: string, q: Queryable = db) {
  await ensureJadwalShiftTables();
  const ids = [...new Set(karyawanIds.filter((id) => Number.isInteger(id) && id > 0))];
  const hasil = new Map<string, JadwalHari>();
  if (ids.length === 0) return hasil;
  const r = await muatResolver(ids, q);
  const [rows] = await q.query(
    `SELECT karyawan_id, tanggal, shift_id, kode, nama_shift, jam_masuk, jam_pulang, is_libur, catatan
       FROM jadwal_shift WHERE karyawan_id IN (?) AND tanggal BETWEEN ? AND ?`,
    [ids, mulai, sampai]
  );
  const khusus = new Map<string, Row>();
  for (const row of rows as Row[]) khusus.set(kunciJadwal(Number(row.karyawan_id), normalizeYmd(row.tanggal) ?? ""), row);
  for (const tgl of rentangTanggal(mulai, sampai, 1000)) {
    for (const id of ids) {
      const k = kunciJadwal(id, tgl);
      const row = khusus.get(k);
      hasil.set(k, row ? jadwalDariBaris(r, row) : jadwalUtama(r, id, tgl));
    }
  }
  return hasil;
}

export async function getJadwalSatu(karyawanId: number, ymd: string) {
  const peta = await getJadwalRentang([karyawanId], ymd, ymd);
  return peta.get(kunciJadwal(karyawanId, ymd)) ?? null;
}

// ---- Hitung ulang presensi ----

/** Jadwal yang dipakai satu baris presensi: salinan di presensi kalau ada, kalau tidak dari jadwal efektif. */
export function jadwalPresensi(p: Row, cadangan: JadwalHari | null | undefined) {
  if (p.nama_shift) {
    const libur = keDetik(p.jadwal_masuk) === null;
    return { nama: String(p.nama_shift), masuk: libur ? null : String(p.jadwal_masuk), pulang: jamAtauNull(p.jadwal_pulang), libur };
  }
  if (!cadangan) return null;
  return { nama: cadangan.nama, masuk: cadangan.libur ? null : cadangan.masuk, pulang: cadangan.libur ? null : cadangan.pulang, libur: cadangan.libur };
}

type TargetHitung = { karyawanId: number; tanggal: string; jadwal: Pick<JadwalHari, "nama" | "masuk" | "pulang" | "libur"> };

/**
 * Terapkan jadwal ke presensi yang sudah ada (status Terlambat & Pulang Cepat dihitung ulang).
 * Mengembalikan catatan perubahan status per kunciJadwal (hanya yang statusnya berubah).
 */
export async function hitungUlangPresensi(q: Queryable, target: TargetHitung[]) {
  const catatan = new Map<string, string>();
  if (target.length === 0) return catatan;
  const ids = [...new Set(target.map((t) => t.karyawanId))];
  const tanggal = target.map((t) => t.tanggal).sort();
  const [rows] = await q.query(
    `SELECT karyawan_id, tanggal, jam_masuk, jam_pulang, status, status_pulang
       FROM presensi WHERE karyawan_id IN (?) AND tanggal BETWEEN ? AND ?`,
    [ids, tanggal[0], tanggal[tanggal.length - 1]]
  );
  const presensi = new Map((rows as Row[]).map((p) => [kunciJadwal(Number(p.karyawan_id), normalizeYmd(p.tanggal) ?? ""), p]));

  for (const t of target) {
    const k = kunciJadwal(t.karyawanId, t.tanggal);
    const p = presensi.get(k);
    if (!p || keDetik(p.jam_masuk) === null) continue;
    const statusLama = String(p.status ?? "");
    // Status lain (kalau ada yang diisi manual) tidak disentuh.
    if (statusLama && statusLama !== "Tepat Waktu" && statusLama !== "Terlambat") continue;
    const masuk = t.jadwal.libur ? null : t.jadwal.masuk;
    const pulang = t.jadwal.libur ? null : t.jadwal.pulang;
    const hm = hitungMasuk(masuk, p.jam_masuk);
    const hp = hitungPulang(pulang, p.jam_pulang);
    await q.query(
      `UPDATE presensi SET jadwal_masuk = ?, jadwal_pulang = ?, nama_shift = ?, status = ?, menit_terlambat = ?,
              status_pulang = ?, menit_pulang_cepat = ?
        WHERE karyawan_id = ? AND tanggal = ?`,
      [masuk, pulang, t.jadwal.nama.slice(0, 60), hm.status, hm.menitTerlambat, hp.statusPulang, hp.menitPulangCepat, t.karyawanId, t.tanggal]
    );
    const bagian: string[] = [];
    if (statusLama !== hm.status) bagian.push(`${statusLama || "-"} → ${hm.status}`);
    const pulangLama = String(p.status_pulang ?? "");
    if (pulangLama !== (hp.statusPulang ?? "")) bagian.push(hp.statusPulang ? `jadi Pulang Cepat ${hp.menitPulangCepat} menit` : "tidak lagi Pulang Cepat");
    if (bagian.length) catatan.set(k, `Presensi: ${bagian.join(", ")}`);
  }
  return catatan;
}

/** Dipakai Edit Kehadiran: hitung ulang status satu presensi setelah jamnya diubah HC. */
export async function hitungUlangSatuPresensi(karyawanId: number, tanggal: string) {
  await ensureJadwalShiftTables();
  const [rows] = await db.query(
    "SELECT nama_shift, jadwal_masuk, jadwal_pulang FROM presensi WHERE karyawan_id = ? AND tanggal = ? LIMIT 1",
    [karyawanId, tanggal]
  );
  const p = (rows as Row[])[0];
  if (!p) return;
  const jadwal = jadwalPresensi(p, p.nama_shift ? null : await getJadwalSatu(karyawanId, tanggal));
  if (jadwal) await hitungUlangPresensi(db, [{ karyawanId, tanggal, jadwal }]);
}

// ---- Simpan perubahan jadwal per tanggal ----

export type PerubahanJadwal = {
  karyawanId: number;
  tanggal: string;
  /** true = hapus jadwal khusus (kembali ke Shift Utama). */
  hapus?: boolean;
  /** Shift dasar; null = jam khusus tanpa shift dasar (masuk wajib). */
  shiftId?: number | null;
  /** Kosong = pakai jam bawaan shift. */
  masuk?: string | null;
  pulang?: string | null;
};

export type HasilTerapkan = {
  diubah: number;
  sama: number;
  dihitungUlang: number;
  /** Ringkasan per perubahan, untuk pratinjau. */
  rincian: { karyawanId: number; tanggal: string; sebelum: string; sesudah: string; adaAbsen: boolean }[];
};

const LABEL_UTAMA = " (Shift Utama)";
const teksLog = (j: JadwalHari) => `${teksJadwal(j)}${j.sumber === "tanggal" ? "" : LABEL_UTAMA}`.slice(0, 120);

/**
 * Hitung (dan kalau simpan = true, simpan) perubahan jadwal per tanggal.
 * Perubahan yang hasilnya sama dengan jadwal yang berlaku sekarang dilewati.
 * Presensi yang sudah ada di tanggal itu dihitung ulang dan dicatat di riwayat.
 */
export async function terapkanPerubahanJadwal(
  perubahan: PerubahanJadwal[],
  opsi: { sumber: string; alasan: string | null; user: PenggunaLog; simpan: boolean }
): Promise<HasilTerapkan> {
  await ensureJadwalShiftTables();
  const hasil: HasilTerapkan = { diubah: 0, sama: 0, dihitungUlang: 0, rincian: [] };
  if (perubahan.length === 0) return hasil;

  const ids = [...new Set(perubahan.map((p) => p.karyawanId))];
  const tanggal = perubahan.map((p) => p.tanggal).sort();
  const mulai = tanggal[0];
  const sampai = tanggal[tanggal.length - 1];

  const conn = await db.getConnection();
  try {
    if (opsi.simpan) await conn.beginTransaction();
    const r = await muatResolver(ids, conn);
    const sekarang = await getJadwalRentang(ids, mulai, sampai, conn);
    const [absenRows] = await conn.query(
      "SELECT karyawan_id, tanggal FROM presensi WHERE karyawan_id IN (?) AND tanggal BETWEEN ? AND ?",
      [ids, mulai, sampai]
    );
    const adaAbsen = new Set((absenRows as Row[]).map((p) => kunciJadwal(Number(p.karyawan_id), normalizeYmd(p.tanggal) ?? "")));

    const upsert: unknown[][] = [];
    const hapus: [number, string][] = [];
    const log: { karyawanId: number; tanggal: string; sebelum: string; sesudah: string }[] = [];
    const hitung: TargetHitung[] = [];
    const sudah = new Set<string>();

    for (const p of perubahan) {
      const k = kunciJadwal(p.karyawanId, p.tanggal);
      if (sudah.has(k)) continue; // perubahan ganda untuk sel yang sama: pakai yang pertama
      sudah.add(k);
      const sebelum = sekarang.get(k);
      if (!sebelum) continue;

      let sesudah: JadwalHari;
      if (p.hapus) {
        if (sebelum.sumber !== "tanggal") {
          hasil.sama++;
          continue;
        }
        sesudah = jadwalUtama(r, p.karyawanId, p.tanggal);
        hapus.push([p.karyawanId, p.tanggal]);
      } else {
        const m = p.shiftId ? r.master.get(p.shiftId) : undefined;
        if (p.shiftId && !m) throw new Error("Shift tidak ditemukan.");
        const libur = Boolean(m?.libur);
        const masuk = libur ? null : (p.masuk ?? m?.masuk ?? null);
        const pulang = libur ? null : p.pulang !== undefined ? p.pulang : (m?.pulang ?? null);
        sesudah = {
          sumber: "tanggal",
          shiftId: m?.id ?? null,
          kode: m?.kode ?? "JK",
          nama: m?.nama ?? "Jam Khusus",
          masuk,
          pulang,
          libur,
          khusus: !libur && (!m || keDetik(m.masuk) !== keDetik(masuk) || keDetik(m.pulang) !== keDetik(pulang)),
          warna: m?.warna ?? "abu",
          catatan: opsi.alasan,
        };
        if (jadwalSama(sebelum, sesudah)) {
          hasil.sama++;
          continue;
        }
        upsert.push([
          p.karyawanId,
          p.tanggal,
          sesudah.shiftId,
          sesudah.kode,
          sesudah.nama,
          sesudah.masuk,
          sesudah.pulang,
          libur ? 1 : 0,
          opsi.sumber,
          opsi.alasan,
          opsi.user.id,
        ]);
      }

      hasil.diubah++;
      const absen = adaAbsen.has(k);
      hasil.rincian.push({ karyawanId: p.karyawanId, tanggal: p.tanggal, sebelum: teksLog(sebelum), sesudah: teksLog(sesudah), adaAbsen: absen });
      log.push({ karyawanId: p.karyawanId, tanggal: p.tanggal, sebelum: teksLog(sebelum), sesudah: teksLog(sesudah) });
      if (absen) hitung.push({ karyawanId: p.karyawanId, tanggal: p.tanggal, jadwal: sesudah });
    }

    if (!opsi.simpan) {
      hasil.dihitungUlang = hitung.length;
      return hasil;
    }

    for (let i = 0; i < upsert.length; i += 500) {
      await conn.query(
        `INSERT INTO jadwal_shift (karyawan_id, tanggal, shift_id, kode, nama_shift, jam_masuk, jam_pulang, is_libur, sumber, catatan, updated_by)
         VALUES ?
         ON DUPLICATE KEY UPDATE shift_id = VALUES(shift_id), kode = VALUES(kode), nama_shift = VALUES(nama_shift),
           jam_masuk = VALUES(jam_masuk), jam_pulang = VALUES(jam_pulang), is_libur = VALUES(is_libur),
           sumber = VALUES(sumber), catatan = VALUES(catatan), updated_by = VALUES(updated_by)`,
        [upsert.slice(i, i + 500)]
      );
    }
    for (let i = 0; i < hapus.length; i += 500) {
      await conn.query("DELETE FROM jadwal_shift WHERE (karyawan_id, tanggal) IN (?)", [hapus.slice(i, i + 500)]);
    }
    const catatan = await hitungUlangPresensi(conn, hitung);
    hasil.dihitungUlang = hitung.length;
    const baris = log.map((l) => [
      l.karyawanId,
      l.tanggal,
      l.sebelum,
      l.sesudah,
      opsi.sumber,
      opsi.alasan,
      catatan.get(kunciJadwal(l.karyawanId, l.tanggal)) ?? null,
      opsi.user.id,
      opsi.user.nama.slice(0, 100),
    ]);
    for (let i = 0; i < baris.length; i += 500) {
      await conn.query(
        "INSERT INTO jadwal_shift_log (karyawan_id, tanggal, sebelum, sesudah, sumber, alasan, hitung_ulang, admin_id, admin_nama) VALUES ?",
        [baris.slice(i, i + 500)]
      );
    }
    await conn.commit();
    return hasil;
  } catch (error) {
    if (opsi.simpan) await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

// ---- Shift Utama ----

export async function aturShiftUtama(karyawanIds: number[], polaId: number | null, user: PenggunaLog) {
  await ensureJadwalShiftTables();
  const ids = [...new Set(karyawanIds)];
  if (ids.length === 0) return 0;
  const pola = await getPolaShift();
  const namaPola = new Map(pola.map((p) => [p.id, p.nama]));
  if (polaId !== null && !namaPola.has(polaId)) throw new Error("Shift Utama tidak ditemukan.");

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [lama] = await conn.query("SELECT karyawan_id, pola_id FROM shift_karyawan WHERE karyawan_id IN (?)", [ids]);
    const polaLama = new Map((lama as Row[]).map((r) => [Number(r.karyawan_id), Number(r.pola_id)]));
    const teks = (id: number | undefined | null) => (id ? `Shift Utama: ${namaPola.get(id) ?? "?"}` : "Shift Utama: (belum diatur)");
    const berubah = ids.filter((id) => (polaLama.get(id) ?? null) !== polaId);
    if (berubah.length === 0) {
      await conn.rollback();
      return 0;
    }
    if (polaId === null) {
      await conn.query("DELETE FROM shift_karyawan WHERE karyawan_id IN (?)", [berubah]);
    } else {
      await conn.query(
        `INSERT INTO shift_karyawan (karyawan_id, pola_id, updated_by) VALUES ?
         ON DUPLICATE KEY UPDATE pola_id = VALUES(pola_id), updated_by = VALUES(updated_by)`,
        [berubah.map((id) => [id, polaId, user.id])]
      );
    }
    await conn.query(
      "INSERT INTO jadwal_shift_log (karyawan_id, tanggal, sebelum, sesudah, sumber, admin_id, admin_nama) VALUES ?",
      [berubah.map((id) => [id, null, teks(polaLama.get(id)), teks(polaId), "shift_utama", user.id, user.nama.slice(0, 100)])]
    );
    await conn.commit();
    return berubah.length;
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

// ---- Data halaman ----

export type KaryawanJadwal = {
  id: number;
  nama: string;
  idKaryawan: string;
  organisasi: string;
  gelar: string;
  jenisJadwal: string;
  polaId: number | null;
};

export async function getKaryawanJadwal(): Promise<KaryawanJadwal[]> {
  await ensureJadwalShiftTables();
  const [rows] = await db.query(
    `SELECT k.id, k.nama, k.id_karyawan, k.organisasi, ${gelarSql("k")} AS gelar, k.jenis_jadwal, sk.pola_id
       FROM karyawan k
       LEFT JOIN shift_karyawan sk ON sk.karyawan_id = k.id
      WHERE k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif'
      ORDER BY k.nama`
  );
  return (rows as Row[]).map((r) => ({
    id: Number(r.id),
    nama: String(r.nama ?? ""),
    idKaryawan: String(r.id_karyawan ?? ""),
    organisasi: String(r.organisasi ?? ""),
    gelar: String(r.gelar ?? ""),
    jenisJadwal: String(r.jenis_jadwal || "Tetap"),
    polaId: r.pola_id == null ? null : Number(r.pola_id),
  }));
}

/** Satu sel kalender (dipadatkan supaya data sebulan tidak besar). */
export type SelKalender = {
  /** shift_master.id */
  s: number | null;
  k: string;
  n: string;
  m: string;
  p: string;
  /** 1 = libur */
  l: 0 | 1;
  /** t = diatur per tanggal, u = Shift Utama, d = default */
  b: "t" | "u" | "d";
  /** 1 = jam diubah dari bawaan shift */
  x: 0 | 1;
  w: string;
  c: string;
  /** 1 = sudah ada presensi */
  a: 0 | 1;
};

export async function getDataKalender(karyawanIds: number[], mulai: string, sampai: string) {
  const peta = await getJadwalRentang(karyawanIds, mulai, sampai);
  const absen = new Set<string>();
  if (karyawanIds.length > 0) {
    const [rows] = await db.query("SELECT karyawan_id, tanggal FROM presensi WHERE karyawan_id IN (?) AND tanggal BETWEEN ? AND ?", [
      karyawanIds,
      mulai,
      sampai,
    ]);
    for (const p of rows as Row[]) absen.add(kunciJadwal(Number(p.karyawan_id), normalizeYmd(p.tanggal) ?? ""));
  }
  const sel: Record<string, SelKalender> = {};
  for (const [k, j] of peta) {
    sel[k] = {
      s: j.shiftId,
      k: j.kode,
      n: j.nama,
      m: j.masuk ? j.masuk.slice(0, 5) : "",
      p: j.pulang ? j.pulang.slice(0, 5) : "",
      l: j.libur ? 1 : 0,
      b: j.sumber === "tanggal" ? "t" : j.sumber === "utama" ? "u" : "d",
      x: j.khusus ? 1 : 0,
      w: j.warna,
      c: j.catatan ?? "",
      a: absen.has(k) ? 1 : 0,
    };
  }
  return sel;
}

export type BarisRiwayat = {
  id: number;
  karyawanId: number;
  nama: string;
  tanggal: string | null;
  sebelum: string;
  sesudah: string;
  sumber: string;
  alasan: string;
  hitungUlang: string;
  adminNama: string;
  waktu: string;
};

export async function getRiwayat(batas = 500): Promise<BarisRiwayat[]> {
  await ensureJadwalShiftTables();
  const [rows] = await db.query(
    `SELECT l.id, l.karyawan_id, k.nama, l.tanggal, l.sebelum, l.sesudah, l.sumber, l.alasan, l.hitung_ulang, l.admin_nama,
            DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i') AS waktu
       FROM jadwal_shift_log l
       LEFT JOIN karyawan k ON k.id = l.karyawan_id
      ORDER BY l.id DESC
      LIMIT ${Math.max(1, Math.min(2000, Math.floor(batas)))}`
  );
  return (rows as Row[]).map((r) => ({
    id: Number(r.id),
    karyawanId: Number(r.karyawan_id),
    nama: String(r.nama ?? "(karyawan dihapus)"),
    tanggal: r.tanggal ? normalizeYmd(r.tanggal) : null,
    sebelum: String(r.sebelum ?? ""),
    sesudah: String(r.sesudah ?? ""),
    sumber: String(r.sumber ?? ""),
    alasan: String(r.alasan ?? ""),
    hitungUlang: String(r.hitung_ulang ?? ""),
    adminNama: String(r.admin_nama ?? ""),
    waktu: String(r.waktu ?? ""),
  }));
}
