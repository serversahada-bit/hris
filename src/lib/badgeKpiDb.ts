import "server-only";
import type { Pool, PoolConnection } from "mysql2/promise";
import db from "./db";
import { gelarSql } from "./pangkat";
import { todayYmd } from "./timezone";
import { PushBroadcastError, sendPushPerPerangkat } from "./push";
import {
  KOMPONEN,
  KOMPONEN_LABEL,
  PENGATURAN_AWAL,
  WARNA_BADGE_LAMA,
  SKOR_MAKS,
  cekNilai,
  dariFormatLama,
  formatAngka,
  formatSkor,
  hitungSkor,
  isKelompok,
  labelPeriode,
  pengaturanSama,
  skemaKaryawan,
  skemaSama,
  teksBobot,
  teksSumberBobot,
  tentukanTingkat,
  validasiPengaturan,
  type KomponenKey,
  type NilaiKomponen,
  type PengaturanBadge,
  type SkemaNilai,
} from "./badgeKpi";

/*
 * Nilai Badge KPI (menu Nilai Badge). Tabel (dibaca juga oleh absen-main /report_karyawan):
 * - kpi_badge            : hasil per karyawan per bulan. badge = teks badge; skor NULL = badge lama dari Excel
 *                          (tanpa nilai). warna = kunci palet (lib/badgeKpi WARNA_BADGE). notif_at = push terkirim.
 *                          Baris hanya ada kalau badge sudah ditentukan (nilai lengkap, atau badge lama).
 * - kpi_nilai            : nilai Kinerja/Marketing/Perilaku yang diinput (boleh belum lengkap), plus bobot yang
 *                          dikunci untuk karyawan itu di bulan itu (kelompok pangkat, organisasi_bobot, bobot_*).
 * - kpi_badge_pengaturan : pengaturan saat ini (id = 1, JSON).
 * - kpi_badge_periode    : pengaturan yang dikunci per bulan (JSON), dibuat saat nilai pertama bulan itu disimpan.
 */

type Queryable = Pool | PoolConnection;

let ensured: Promise<void> | null = null;

export function ensureBadgeKpiTables() {
  ensured ??= migrate().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

async function adaKolom(tabel: string, kolom: string) {
  const [rows] = await db.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tabel, kolom]
  );
  return (rows as unknown[]).length > 0;
}

async function migrate() {
  // Sama dengan absen-main migrations/2026-12-04_kpi_badge.sql (untuk database yang belum punya tabelnya).
  await db.query(`
    CREATE TABLE IF NOT EXISTS kpi_badge (
      id INT NOT NULL AUTO_INCREMENT,
      karyawan_id INT NOT NULL,
      periode CHAR(7) NOT NULL COMMENT 'Format YYYY-MM, contoh 2026-11',
      badge VARCHAR(50) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_karyawan_periode (karyawan_id, periode),
      KEY idx_periode (periode)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  // Tabel baru memakai collation yang sama dengan kpi_badge supaya JOIN/UNION kolom periode tidak bentrok collation.
  const [coll] = await db.query(
    "SELECT TABLE_COLLATION AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge'"
  );
  const collation = String((coll as { c: string | null }[])[0]?.c ?? "");
  const opsiTabel = /^utf8mb4_[a-z0-9_]+$/.test(collation)
    ? `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}`
    : "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

  const kolomBadge: [string, string][] = [
    ["skor", "ADD COLUMN skor DECIMAL(12,2) NULL DEFAULT NULL COMMENT 'NULL = badge lama dari Excel' AFTER badge"],
    ["warna", "ADD COLUMN warna VARCHAR(20) NULL DEFAULT NULL AFTER skor"],
    ["notif_at", "ADD COLUMN notif_at DATETIME NULL DEFAULT NULL AFTER warna"],
    ["updated_by", "ADD COLUMN updated_by INT NULL DEFAULT NULL AFTER notif_at"],
  ];
  for (const [kolom, ddl] of kolomBadge) {
    if (!(await adaKolom("kpi_badge", kolom))) await db.query(`ALTER TABLE kpi_badge ${ddl}`);
  }
  // Skor boleh lebih dari 100 (nilai di atas Nilai Maks), jadi kolom lama DECIMAL(5,2) (maks 999,99) diperlebar.
  const [presisi] = await db.query(
    `SELECT NUMERIC_PRECISION AS p FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'skor'`
  );
  if (Number((presisi as { p: number }[])[0]?.p) < 12) {
    await db.query("ALTER TABLE kpi_badge MODIFY COLUMN skor DECIMAL(12,2) NULL DEFAULT NULL COMMENT 'NULL = badge lama dari Excel'");
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS kpi_nilai (
      id INT NOT NULL AUTO_INCREMENT,
      karyawan_id INT NOT NULL,
      periode CHAR(7) NOT NULL,
      kinerja DECIMAL(12,4) NULL DEFAULT NULL,
      marketing DECIMAL(12,4) NULL DEFAULT NULL,
      perilaku DECIMAL(12,4) NULL DEFAULT NULL,
      updated_by INT NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_karyawan_periode (karyawan_id, periode),
      KEY idx_periode (periode)
    ) ${opsiTabel}
  `);
  const kolomNilai: [string, string][] = [
    ["kelompok", "ADD COLUMN kelompok VARCHAR(20) NULL DEFAULT NULL COMMENT 'Pangkat untuk bobot & batas badge; Lainnya = kosong/di luar daftar' AFTER perilaku"],
    ["organisasi_bobot", "ADD COLUMN organisasi_bobot VARCHAR(50) NULL DEFAULT NULL COMMENT 'NULL = bobot cadangan (Semua Organisasi)' AFTER kelompok"],
    ["bobot_kinerja", "ADD COLUMN bobot_kinerja DECIMAL(5,2) NULL DEFAULT NULL AFTER organisasi_bobot"],
    ["bobot_marketing", "ADD COLUMN bobot_marketing DECIMAL(5,2) NULL DEFAULT NULL AFTER bobot_kinerja"],
    ["bobot_perilaku", "ADD COLUMN bobot_perilaku DECIMAL(5,2) NULL DEFAULT NULL AFTER bobot_marketing"],
  ];
  for (const [kolom, ddl] of kolomNilai) {
    if (!(await adaKolom("kpi_nilai", kolom))) await db.query(`ALTER TABLE kpi_nilai ${ddl}`);
  }
  // Nilai boleh 4 desimal (sama persis dengan Excel HC); kolom lama DECIMAL(10,2) diperlebar tanpa mengubah isinya.
  const [skala] = await db.query(
    `SELECT COLUMN_NAME AS k FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_nilai'
     AND COLUMN_NAME IN ('kinerja', 'marketing', 'perilaku') AND NUMERIC_SCALE < 4`
  );
  if ((skala as unknown[]).length > 0) {
    await db.query(
      `ALTER TABLE kpi_nilai MODIFY COLUMN kinerja DECIMAL(12,4) NULL DEFAULT NULL,
       MODIFY COLUMN marketing DECIMAL(12,4) NULL DEFAULT NULL, MODIFY COLUMN perilaku DECIMAL(12,4) NULL DEFAULT NULL`
    );
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS kpi_badge_pengaturan (
      id TINYINT NOT NULL,
      isi TEXT NOT NULL,
      updated_by INT NULL DEFAULT NULL,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ${opsiTabel}
  `);
  await db.query("INSERT IGNORE INTO kpi_badge_pengaturan (id, isi) VALUES (1, ?)", [JSON.stringify(PENGATURAN_AWAL)]);
  await db.query(`
    CREATE TABLE IF NOT EXISTS kpi_badge_periode (
      periode CHAR(7) NOT NULL,
      isi TEXT NOT NULL,
      updated_by INT NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (periode)
    ) ${opsiTabel}
  `);

  // Pengaturan format lama (bobot sama untuk semua) → format per Organisasi × Pangkat. Great hanya membaca format baru.
  const [pRows] = await db.query("SELECT id, isi FROM kpi_badge_pengaturan");
  for (const r of pRows as { id: number; isi: string }[]) {
    const baru = isiFormatBaru(r.isi);
    if (baru) await db.query("UPDATE kpi_badge_pengaturan SET isi = ? WHERE id = ?", [baru, r.id]);
  }
  const [sRows] = await db.query("SELECT periode, isi FROM kpi_badge_periode");
  for (const r of sRows as { periode: string; isi: string }[]) {
    const baru = isiFormatBaru(r.isi);
    if (baru) await db.query("UPDATE kpi_badge_periode SET isi = ? WHERE periode = ?", [baru, r.periode]);
  }

  // Nilai yang disimpan sebelum ada kunci bobot per karyawan: kunci dengan pengaturan bulannya & data karyawan saat ini.
  const [tanpaSkema] = await db.query(
    `SELECT n.id, n.periode, k.pangkat, k.organisasi FROM kpi_nilai n LEFT JOIN karyawan k ON k.id = n.karyawan_id
     WHERE n.kelompok IS NULL OR n.bobot_kinerja IS NULL OR n.bobot_marketing IS NULL OR n.bobot_perilaku IS NULL`
  );
  const cache = new Map<string, PengaturanBadge>();
  for (const r of tanpaSkema as { id: number; periode: string; pangkat: string | null; organisasi: string | null }[]) {
    if (!cache.has(r.periode)) cache.set(r.periode, (await getPengaturanPeriode(r.periode)) ?? (await getPengaturanAktif()));
    await db.query(`UPDATE kpi_nilai SET ${SET_SKEMA} WHERE id = ?`, [
      ...nilaiSkema(skemaKaryawan(cache.get(r.periode)!, r.pangkat, r.organisasi)),
      r.id,
    ]);
  }

  // Badge lama dari Excel: warnanya disamakan dengan warna yang selama ini dipakai Great. Yang tidak cocok tetap NULL (abu-abu).
  const kasus = Object.entries(WARNA_BADGE_LAMA);
  await db.query(
    `UPDATE kpi_badge SET warna = CASE LOWER(TRIM(badge)) ${kasus.map(() => "WHEN ? THEN ?").join(" ")} END
     WHERE warna IS NULL AND skor IS NULL AND LOWER(TRIM(badge)) IN (?)`,
    [...kasus.flat(), kasus.map(([nama]) => nama)]
  );
}

/** JSON format baru kalau isi masih format lama dan sah; null kalau tidak perlu diubah. */
function isiFormatBaru(isi: unknown): string | null {
  try {
    const obj = JSON.parse(String(isi));
    if (!obj || obj.maks !== undefined || !obj.komponen) return null;
    const hasil = validasiPengaturan(dariFormatLama(obj));
    return "pengaturan" in hasil ? JSON.stringify(hasil.pengaturan) : null;
  } catch {
    return null;
  }
}

const SET_SKEMA = "kelompok = ?, organisasi_bobot = ?, bobot_kinerja = ?, bobot_marketing = ?, bobot_perilaku = ?";

function nilaiSkema(s: SkemaNilai) {
  return [s.kelompok, s.organisasi, s.bobot.kinerja, s.bobot.marketing, s.bobot.perilaku];
}

/** Bulan berjalan (WIB), "YYYY-MM". Bulan setelahnya belum boleh dinilai. */
export function periodeSekarang() {
  return todayYmd().slice(0, 7);
}

export function parseIsiPengaturan(isi: unknown): PengaturanBadge | null {
  try {
    const hasil = validasiPengaturan(dariFormatLama(JSON.parse(String(isi))));
    return "pengaturan" in hasil ? hasil.pengaturan : null;
  } catch {
    return null;
  }
}

export async function getPengaturanAktif(q: Queryable = db): Promise<PengaturanBadge> {
  const [rows] = await q.query("SELECT isi FROM kpi_badge_pengaturan WHERE id = 1 LIMIT 1");
  return parseIsiPengaturan((rows as { isi: string }[])[0]?.isi) ?? PENGATURAN_AWAL;
}

export async function simpanPengaturanAktif(p: PengaturanBadge, userId: number) {
  await db.query(
    `INSERT INTO kpi_badge_pengaturan (id, isi, updated_by) VALUES (1, ?, ?)
     ON DUPLICATE KEY UPDATE isi = ?, updated_by = ?`,
    [JSON.stringify(p), userId, JSON.stringify(p), userId]
  );
}

/** Pengaturan yang dikunci untuk bulan ini; null = belum ada nilai yang disimpan di bulan ini. */
export async function getPengaturanPeriode(periode: string, q: Queryable = db): Promise<PengaturanBadge | null> {
  const [rows] = await q.query("SELECT isi FROM kpi_badge_periode WHERE periode = ? LIMIT 1", [periode]);
  const row = (rows as { isi: string }[])[0];
  return row ? parseIsiPengaturan(row.isi) ?? PENGATURAN_AWAL : null;
}

/** Kunci bulan ini dengan pengaturan saat ini (kalau belum), lalu kembalikan pengaturan bulan ini. */
async function kunciPeriode(conn: PoolConnection, periode: string, userId: number) {
  const aktif = await getPengaturanAktif(conn);
  await conn.query("INSERT IGNORE INTO kpi_badge_periode (periode, isi, updated_by) VALUES (?, ?, ?)", [
    periode,
    JSON.stringify(aktif),
    userId,
  ]);
  return (await getPengaturanPeriode(periode, conn)) ?? aktif;
}

export async function getDaftarPeriodeTerkunci(): Promise<string[]> {
  const [rows] = await db.query("SELECT periode FROM kpi_badge_periode ORDER BY periode DESC");
  return (rows as { periode: string }[]).map((r) => r.periode);
}

/** Bulan yang punya data (nilai, badge, atau pengaturan terkunci), terbaru dulu. */
export async function getDaftarPeriodeAda(): Promise<string[]> {
  const [rows] = await db.query(
    `SELECT periode FROM kpi_nilai UNION SELECT periode FROM kpi_badge UNION SELECT periode FROM kpi_badge_periode
     ORDER BY periode DESC`
  );
  return (rows as { periode: string }[]).map((r) => r.periode);
}

const angka = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function nilaiDariRow(r: Partial<Record<KomponenKey, unknown>> | undefined): NilaiKomponen {
  return {
    kinerja: angka(r?.kinerja),
    marketing: angka(r?.marketing),
    perilaku: angka(r?.perilaku),
  };
}

/** Bobot yang dikunci di baris kpi_nilai; null kalau belum ada. */
function skemaDariRow(r: Record<string, unknown> | undefined): SkemaNilai | null {
  if (!r || !isKelompok(r.kelompok)) return null;
  const bobot = { kinerja: angka(r.bobot_kinerja), marketing: angka(r.bobot_marketing), perilaku: angka(r.bobot_perilaku) };
  if (KOMPONEN.some((k) => bobot[k] === null)) return null;
  return {
    kelompok: r.kelompok,
    organisasi: r.organisasi_bobot ? String(r.organisasi_bobot) : null,
    bobot: bobot as SkemaNilai["bobot"],
  };
}

const KOLOM_SKEMA = "n.kelompok, n.organisasi_bobot, n.bobot_kinerja, n.bobot_marketing, n.bobot_perilaku";

export type BarisNilai = {
  id: number;
  nama: string;
  idKaryawan: string;
  organisasi: string;
  /** Pangkat di data karyawan saat ini (teks apa adanya). */
  pangkat: string;
  gelar: string;
  nonAktif: boolean;
  nilai: NilaiKomponen;
  /** Bobot yang sudah dikunci untuk bulan ini; null = belum punya nilai (ikut pengaturan bulan ini saat disimpan). */
  skema: SkemaNilai | null;
  badge: string | null;
  skor: number | null;
  warna: string | null;
  notif: boolean;
};

export type StatusPenilaian = "lengkap" | "badge_lama" | "belum_lengkap" | "belum_dinilai";

export function statusPenilaian(b: Pick<BarisNilai, "nilai" | "badge" | "skor">): StatusPenilaian {
  if (b.badge && b.skor !== null) return "lengkap";
  if (b.badge) return "badge_lama";
  return KOMPONEN.some((k) => b.nilai[k] !== null) ? "belum_lengkap" : "belum_dinilai";
}

/** Daftar penilaian satu bulan: karyawan Aktif + karyawan yang sudah punya nilai/badge di bulan itu. */
export async function getBarisPeriode(periode: string): Promise<BarisNilai[]> {
  const [rows] = await db.query(
    `SELECT k.id, k.nama, k.id_karyawan, k.organisasi, k.pangkat, k.status_karyawan, ${gelarSql("k")} AS gelar,
            n.kinerja, n.marketing, n.perilaku, ${KOLOM_SKEMA}, b.badge, b.skor, b.warna, b.notif_at
     FROM karyawan k
     LEFT JOIN kpi_nilai n ON n.karyawan_id = k.id AND n.periode = ?
     LEFT JOIN kpi_badge b ON b.karyawan_id = k.id AND b.periode = ?
     WHERE (k.status_karyawan IS NULL OR k.status_karyawan != 'Non-Aktif') OR n.id IS NOT NULL OR b.id IS NOT NULL
     ORDER BY k.nama ASC`,
    [periode, periode]
  );
  return (rows as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    nama: String(r.nama ?? "") || `Karyawan #${r.id}`,
    idKaryawan: String(r.id_karyawan ?? "").trim(),
    organisasi: String(r.organisasi ?? "").trim(),
    pangkat: String(r.pangkat ?? "").trim(),
    gelar: String(r.gelar ?? "").trim(),
    nonAktif: r.status_karyawan === "Non-Aktif",
    nilai: nilaiDariRow(r as Record<KomponenKey, unknown>),
    skema: skemaDariRow(r),
    badge: r.badge ? String(r.badge) : null,
    skor: angka(r.skor),
    warna: r.warna ? String(r.warna) : null,
    notif: Boolean(r.notif_at),
  }));
}

/** Karyawan Aktif (organisasi & pangkat) untuk halaman Pengaturan Badge: jumlah per sel & yang pangkatnya di luar daftar. */
export async function getKaryawanAktifRingkas() {
  const [rows] = await db.query(
    `SELECT nama, TRIM(COALESCE(organisasi, '')) AS organisasi, TRIM(COALESCE(pangkat, '')) AS pangkat
     FROM karyawan WHERE status_karyawan IS NULL OR status_karyawan != 'Non-Aktif' ORDER BY nama ASC`
  );
  return (rows as { nama: string | null; organisasi: string; pangkat: string }[]).map((r) => ({
    nama: String(r.nama ?? "-"),
    organisasi: r.organisasi,
    pangkat: r.pangkat,
  }));
}

export type KaryawanRingkas = Awaited<ReturnType<typeof getKaryawanAktifRingkas>>[number];

// ---- Simpan nilai ----

/** undefined = tidak diubah, null = dikosongkan. */
export type PerubahanNilai = { karyawanId: number; nilai: Partial<Record<KomponenKey, number | null>> };

export type GantiBadge = { nama: string; dari: string; ke: string };

export type HasilSimpanNilai =
  | { error: string }
  | { perluKonfirmasi: GantiBadge[] }
  | { disimpan: number; lengkap: number; belumLengkap: number };

/**
 * Simpan nilai beberapa karyawan dalam satu transaksi. Bulan ini dikunci dengan pengaturan saat ini kalau belum.
 * Bobot karyawan dikunci di baris nilainya saat pertama disimpan (dari pengaturan bulan ini + pangkat & organisasinya).
 * Nilai lengkap → badge dihitung & ditulis ke kpi_badge. Belum lengkap → badge hasil hitungan dihapus
 * (Great menampilkan "Penilaian belum lengkap"), badge lama dari Excel dibiarkan.
 * Kalau badge lama dari Excel akan berganti nama dan belum dikonfirmasi, tidak ada yang disimpan.
 */
export async function simpanNilaiPeriode(
  periode: string,
  perubahan: PerubahanNilai[],
  konfirmasi: boolean,
  userId: number
): Promise<HasilSimpanNilai> {
  if (perubahan.length === 0) return { error: "Tidak ada nilai yang diubah." };
  const ids = [...new Set(perubahan.map((p) => p.karyawanId))];
  if (ids.length !== perubahan.length) return { error: "Ada karyawan yang muncul lebih dari sekali." };

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const p = await kunciPeriode(conn, periode, userId);

    const [kRows] = await conn.query("SELECT id, nama, pangkat, organisasi FROM karyawan WHERE id IN (?)", [ids]);
    const karyawanById = new Map(
      (kRows as { id: number; nama: string | null; pangkat: string | null; organisasi: string | null }[]).map((r) => [Number(r.id), r])
    );
    const [nRows] = await conn.query(
      `SELECT n.karyawan_id, n.kinerja, n.marketing, n.perilaku, ${KOLOM_SKEMA}
       FROM kpi_nilai n WHERE n.periode = ? AND n.karyawan_id IN (?) FOR UPDATE`,
      [periode, ids]
    );
    const barisLama = new Map(
      (nRows as Record<string, unknown>[]).map((r) => [Number(r.karyawan_id), { nilai: nilaiDariRow(r), skema: skemaDariRow(r) }])
    );
    const [bRows] = await conn.query(
      "SELECT karyawan_id, badge, skor FROM kpi_badge WHERE periode = ? AND karyawan_id IN (?) FOR UPDATE",
      [periode, ids]
    );
    const badgeLama = new Map(
      (bRows as { karyawan_id: number; badge: string; skor: unknown }[]).map((r) => [
        Number(r.karyawan_id),
        { badge: r.badge, skor: angka(r.skor) },
      ])
    );

    const errors: string[] = [];
    const ganti: GantiBadge[] = [];
    const rencana = perubahan.map((ubah) => {
      const k = karyawanById.get(ubah.karyawanId);
      if (!k) {
        errors.push(`Karyawan #${ubah.karyawanId} tidak ditemukan.`);
        return null;
      }
      const nama = k.nama || `#${k.id}`;
      const lama = barisLama.get(ubah.karyawanId);
      const skema = lama?.skema ?? skemaKaryawan(p, k.pangkat, k.organisasi);
      const baru = { ...(lama?.nilai ?? { kinerja: null, marketing: null, perilaku: null }) };
      for (const kom of KOMPONEN) {
        if (ubah.nilai[kom] !== undefined) baru[kom] = ubah.nilai[kom] ?? null;
        const salah = cekNilai(KOMPONEN_LABEL[kom], baru[kom]);
        if (salah) errors.push(`${nama}: ${salah}`);
      }
      const skor = hitungSkor(baru, p.maks, skema.bobot);
      if (skor !== null && skor > SKOR_MAKS) errors.push(`${nama}: skor ${formatAngka(skor)} terlalu besar, cek lagi nilainya.`);
      const tingkat = skor === null ? null : tentukanTingkat(skor, p, skema.kelompok);
      const b = badgeLama.get(ubah.karyawanId);
      if (tingkat && b && b.skor === null && b.badge.trim().toLowerCase() !== tingkat.nama.toLowerCase()) {
        ganti.push({ nama, dari: b.badge, ke: tingkat.nama });
      }
      return { karyawanId: ubah.karyawanId, baru, skema, skor, tingkat, badgeLama: b };
    });

    if (errors.length > 0) {
      await conn.rollback();
      const lebih = errors.length > 5 ? ` (dan ${errors.length - 5} kesalahan lain)` : "";
      return { error: errors.slice(0, 5).join("\n") + lebih };
    }
    if (ganti.length > 0 && !konfirmasi) {
      await conn.rollback();
      return { perluKonfirmasi: ganti };
    }

    let lengkap = 0;
    let belumLengkap = 0;
    for (const r of rencana) {
      if (!r) continue;
      const v = KOMPONEN.map((k) => r.baru[k]);
      if (v.every((x) => x === null)) {
        await conn.query("DELETE FROM kpi_nilai WHERE karyawan_id = ? AND periode = ?", [r.karyawanId, periode]);
      } else {
        const skema = nilaiSkema(r.skema);
        await conn.query(
          `INSERT INTO kpi_nilai (karyawan_id, periode, kinerja, marketing, perilaku, kelompok, organisasi_bobot,
                                  bobot_kinerja, bobot_marketing, bobot_perilaku, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE kinerja = ?, marketing = ?, perilaku = ?, ${SET_SKEMA}, updated_by = ?`,
          [r.karyawanId, periode, ...v, ...skema, userId, ...v, ...skema, userId]
        );
      }

      if (r.tingkat && r.skor !== null) {
        lengkap++;
        await conn.query(
          `INSERT INTO kpi_badge (karyawan_id, periode, badge, skor, warna, updated_by) VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE badge = ?, skor = ?, warna = ?, updated_by = ?`,
          [r.karyawanId, periode, r.tingkat.nama, r.skor, r.tingkat.warna, userId, r.tingkat.nama, r.skor, r.tingkat.warna, userId]
        );
      } else {
        if (v.some((x) => x !== null)) belumLengkap++;
        // Badge hasil hitungan tidak berlaku lagi kalau nilainya dikosongkan; badge lama (skor NULL) tetap.
        if (r.badgeLama && r.badgeLama.skor !== null) {
          await conn.query("DELETE FROM kpi_badge WHERE karyawan_id = ? AND periode = ? AND skor IS NOT NULL", [r.karyawanId, periode]);
        }
      }
    }

    await conn.commit();
    return { disimpan: rencana.length, lengkap, belumLengkap };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

// ---- Hitung ulang ----

export type PerubahanHitungUlang = {
  nama: string;
  dari: { badge: string | null; skor: number | null; bobot: string | null };
  ke: { badge: string | null; skor: number | null; bobot: string };
};

export type PratinjauHitungUlang =
  | { error: string }
  | { pengaturanSama: boolean; dinilai: number; perubahan: PerubahanHitungUlang[] };

const teksSkema = (s: SkemaNilai) => `${teksSumberBobot(s)} · ${teksBobot(s.bobot)}`;

/**
 * Hitung ulang semua karyawan yang punya nilai di bulan ini dengan pengaturan `p` dan pangkat/organisasi
 * karyawan saat ini. Nilai yang jadi belum lengkap (mis. bobot komponen kosong berubah dari 0) → badge hitungan dihapus.
 */
async function rencanaHitungUlang(q: Queryable, periode: string, p: PengaturanBadge, kunci = false) {
  const [rows] = await q.query(
    `SELECT n.karyawan_id, k.nama, k.pangkat, k.organisasi, n.kinerja, n.marketing, n.perilaku, ${KOLOM_SKEMA}, b.badge, b.skor
     FROM kpi_nilai n
     JOIN karyawan k ON k.id = n.karyawan_id
     LEFT JOIN kpi_badge b ON b.karyawan_id = n.karyawan_id AND b.periode = n.periode
     WHERE n.periode = ?
     ORDER BY k.nama ASC ${kunci ? "FOR UPDATE" : ""}`,
    [periode]
  );
  // Skor yang tidak muat di kolom kpi_badge.skor (mis. Nilai Maks diubah jadi sangat kecil).
  const melebihi: string[] = [];
  const hasil = (rows as Record<string, unknown>[]).map((r) => {
    const nilai = nilaiDariRow(r);
    const nama = String(r.nama ?? "") || `#${r.karyawan_id}`;
    const skemaLama = skemaDariRow(r);
    const skema = skemaKaryawan(p, r.pangkat as string | null, r.organisasi as string | null);
    const skor = hitungSkor(nilai, p.maks, skema.bobot);
    if (skor !== null && skor > SKOR_MAKS) melebihi.push(`${nama} (skor ${formatAngka(skor)})`);
    const tingkat = skor === null ? null : tentukanTingkat(skor, p, skema.kelompok);
    const dari = { badge: r.badge ? String(r.badge) : null, skor: angka(r.skor) };
    // Belum lengkap: badge lama dari Excel (skor NULL) tetap, badge hitungan dihapus.
    const ke = tingkat ? { badge: tingkat.nama, skor } : { badge: dari.skor === null ? dari.badge : null, skor: null };
    const berubah = dari.badge !== ke.badge || dari.skor !== ke.skor || !skemaLama || !skemaSama(skemaLama, skema);
    return { karyawanId: Number(r.karyawan_id), nama, dari, ke, skemaLama, skema, tingkat, berubah };
  });
  return { hasil, melebihi };
}

function pesanMelebihi(melebihi: string[]) {
  const daftar = melebihi.slice(0, 5).join(", ") + (melebihi.length > 5 ? `, dan ${melebihi.length - 5} lainnya` : "");
  return `Skor terlalu besar dengan pengaturan saat ini: ${daftar}. Cek lagi nilainya atau Nilai Maks di Pengaturan Badge.`;
}

/** Apa yang berubah kalau bulan ini dihitung ulang dengan pengaturan saat ini. */
export async function pratinjauHitungUlang(periode: string): Promise<PratinjauHitungUlang> {
  const [lama, aktif] = await Promise.all([getPengaturanPeriode(periode), getPengaturanAktif()]);
  if (!lama) return { error: `Belum ada nilai yang disimpan untuk ${labelPeriode(periode)}.` };
  const { hasil, melebihi } = await rencanaHitungUlang(db, periode, aktif);
  if (melebihi.length > 0) return { error: pesanMelebihi(melebihi) };
  const perubahan = hasil
    .filter((h) => h.berubah)
    .map((h) => ({
      nama: h.nama,
      dari: { ...h.dari, bobot: h.skemaLama ? teksSkema(h.skemaLama) : null },
      ke: { ...h.ke, bobot: teksSkema(h.skema) },
    }));
  return { pengaturanSama: pengaturanSama(lama, aktif), dinilai: hasil.length, perubahan };
}

/**
 * Ganti pengaturan bulan ini dengan pengaturan saat ini, kunci ulang bobot tiap karyawan sesuai pangkat & organisasinya
 * sekarang, lalu hitung ulang badgenya.
 */
export async function terapkanHitungUlang(periode: string, userId: number): Promise<{ error: string } | { dinilai: number; berubah: number }> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [ada] = await conn.query("SELECT periode FROM kpi_badge_periode WHERE periode = ? FOR UPDATE", [periode]);
    if ((ada as unknown[]).length === 0) {
      await conn.rollback();
      return { error: `Belum ada nilai yang disimpan untuk ${labelPeriode(periode)}.` };
    }
    const aktif = await getPengaturanAktif(conn);
    const { hasil, melebihi } = await rencanaHitungUlang(conn, periode, aktif, true);
    if (melebihi.length > 0) {
      await conn.rollback();
      return { error: pesanMelebihi(melebihi) };
    }
    await conn.query("UPDATE kpi_badge_periode SET isi = ?, updated_by = ? WHERE periode = ?", [JSON.stringify(aktif), userId, periode]);
    let berubah = 0;
    for (const h of hasil) {
      if (h.berubah) berubah++;
      await conn.query(`UPDATE kpi_nilai SET ${SET_SKEMA} WHERE karyawan_id = ? AND periode = ?`, [
        ...nilaiSkema(h.skema),
        h.karyawanId,
        periode,
      ]);
      if (h.tingkat && h.ke.skor !== null) {
        await conn.query(
          `INSERT INTO kpi_badge (karyawan_id, periode, badge, skor, warna, updated_by) VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE badge = ?, skor = ?, warna = ?, updated_by = ?`,
          [h.karyawanId, periode, h.tingkat.nama, h.ke.skor, h.tingkat.warna, userId, h.tingkat.nama, h.ke.skor, h.tingkat.warna, userId]
        );
      } else if (h.dari.skor !== null) {
        await conn.query("DELETE FROM kpi_badge WHERE karyawan_id = ? AND periode = ? AND skor IS NOT NULL", [h.karyawanId, periode]);
      }
    }
    await conn.commit();
    return { dinilai: hasil.length, berubah };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

// ---- Ganti nama Organisasi (menu Master Data) ----

/**
 * Organisasi diganti namanya di Master Data: bobot khusus organisasi itu ikut pindah ke nama baru, di pengaturan saat ini
 * maupun yang terkunci per bulan. Kalau nama baru sudah punya bobot khusus (digabung), bobot nama baru yang dipakai.
 * Dipanggil di dalam transaksi Master Data; tidak melakukan apa-apa kalau tabel badge belum ada.
 */
export async function gantiNamaOrganisasiBadge(lama: string, baru: string, conn: PoolConnection) {
  const [ada] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND (
       (TABLE_NAME = 'kpi_badge_pengaturan' AND COLUMN_NAME = 'isi') OR (TABLE_NAME = 'kpi_badge_periode' AND COLUMN_NAME = 'isi') OR
       (TABLE_NAME = 'kpi_nilai' AND COLUMN_NAME = 'organisasi_bobot'))`
  );
  if (Number((ada as { c: number }[])[0]?.c) !== 3) return;

  const sama = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const ganti = (isi: string): string | null => {
    const p = parseIsiPengaturan(isi);
    if (!p || !p.bobotOrganisasi.some((o) => sama(o.organisasi, lama))) return null;
    const sudahAda = p.bobotOrganisasi.some((o) => sama(o.organisasi, baru) && !sama(o.organisasi, lama));
    const bobotOrganisasi = sudahAda
      ? p.bobotOrganisasi.filter((o) => !sama(o.organisasi, lama))
      : p.bobotOrganisasi.map((o) => (sama(o.organisasi, lama) ? { ...o, organisasi: baru } : o));
    const hasil = validasiPengaturan({ ...p, bobotOrganisasi });
    return "pengaturan" in hasil ? JSON.stringify(hasil.pengaturan) : null;
  };

  const [pRows] = await conn.query("SELECT id, isi FROM kpi_badge_pengaturan FOR UPDATE");
  for (const r of pRows as { id: number; isi: string }[]) {
    const isi = ganti(r.isi);
    if (isi) await conn.query("UPDATE kpi_badge_pengaturan SET isi = ? WHERE id = ?", [isi, r.id]);
  }
  const [sRows] = await conn.query("SELECT periode, isi FROM kpi_badge_periode FOR UPDATE");
  for (const r of sRows as { periode: string; isi: string }[]) {
    const isi = ganti(r.isi);
    if (isi) await conn.query("UPDATE kpi_badge_periode SET isi = ? WHERE periode = ?", [isi, r.periode]);
  }
  await conn.query("UPDATE kpi_nilai SET organisasi_bobot = ? WHERE TRIM(organisasi_bobot) = ?", [baru, lama.trim()]);
}

// ---- Notifikasi ----

/** Jumlah karyawan yang penilaiannya lengkap tapi belum diberi notifikasi. */
export async function hitungBelumNotif(periode: string) {
  const [rows] = await db.query(
    "SELECT COUNT(*) AS c FROM kpi_badge WHERE periode = ? AND skor IS NOT NULL AND notif_at IS NULL",
    [periode]
  );
  return Number((rows as { c: number }[])[0]?.c ?? 0);
}

/**
 * Push "badge sudah keluar" ke karyawan yang penilaiannya lengkap & belum pernah diberi notifikasi bulan ini.
 * Baris diklaim dulu (notif_at diisi) supaya tombol yang ditekan dua kali tidak mengirim dobel.
 * Kalau pengiriman gagal total, klaim dibatalkan supaya bisa dicoba lagi.
 */
export async function kirimNotifBadge(periode: string): Promise<{ error: string } | { karyawan: number; perangkat: number }> {
  const conn = await db.getConnection();
  let target: { karyawan_id: number; badge: string; skor: unknown }[] = [];
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT karyawan_id, badge, skor FROM kpi_badge WHERE periode = ? AND skor IS NOT NULL AND notif_at IS NULL FOR UPDATE",
      [periode]
    );
    target = rows as typeof target;
    if (target.length > 0) {
      await conn.query(
        "UPDATE kpi_badge SET notif_at = NOW() WHERE periode = ? AND karyawan_id IN (?)",
        [periode, target.map((t) => t.karyawan_id)]
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }

  if (target.length === 0) return { error: "Tidak ada karyawan baru yang perlu diberi notifikasi. Semua yang sudah lengkap sudah dikirimi." };

  const byId = new Map(target.map((t) => [Number(t.karyawan_id), t]));
  const bulan = labelPeriode(periode);
  try {
    const perangkat = await sendPushPerPerangkat(
      (karyawanId) => {
        const t = karyawanId === null ? undefined : byId.get(karyawanId);
        if (!t) return null;
        return {
          title: `🏅 Badge KPI ${bulan} sudah keluar`,
          body: `Badge kamu: ${t.badge} (skor ${formatSkor(angka(t.skor))}).\nLihat rinciannya di Report Karyawan.`,
          url: "/report_karyawan",
        };
      },
      "Karyawan yang dinilai belum mengaktifkan notifikasi di Great."
    );
    return { karyawan: target.length, perangkat };
  } catch (error) {
    await db
      .query("UPDATE kpi_badge SET notif_at = NULL WHERE periode = ? AND karyawan_id IN (?)", [periode, [...byId.keys()]])
      .catch((e) => console.error("[Badge] Gagal membatalkan klaim notifikasi:", e));
    if (error instanceof PushBroadcastError) return { error: error.message };
    throw error;
  }
}

