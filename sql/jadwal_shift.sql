-- Migrasi fitur Jadwal Shift (HRIS menu Jadwal Shift, dibaca absen-main saat absen masuk/pulang).
-- Cara pakai: pilih database aplikasi (mis. di phpMyAdmin klik nama database-nya), lalu Import / jalankan file ini.
-- Aman dijalankan lebih dari sekali: tabel/kolom yang sudah ada dilewati, data awal hanya diisi kalau shift_master masih kosong.
-- dashboard-hris juga menjalankan struktur & data awal ini otomatis (ensureJadwalShiftTables) saat halaman terkait dibuka.
-- Salinan file ini ada di absen-main migrations/2026-12-11_jadwal_shift.sql.
--
-- Urutan penentuan jadwal karyawan di suatu tanggal:
--   1. jadwal_shift (diatur khusus untuk tanggal itu)
--   2. Shift Utama karyawan (shift_karyawan → shift_pola → shift_pola_hari)
--   3. karyawan.jam_jadwal_masuk/pulang kalau diisi, lalu pola default (is_default = 1), lalu 08:00.

-- Tabel baru memakai collation yang sama dengan karyawan.
SET @coll := (SELECT TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'karyawan');
SET @opsi := IF(@coll LIKE 'utf8mb4\_%', CONCAT('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=', @coll), 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

-- ---------------------------------------------------------------------------
-- 1. shift_master: daftar shift (Libur = is_libur 1, tanpa jam)
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `shift_master` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `kode` VARCHAR(10) NOT NULL,
  `nama` VARCHAR(60) NOT NULL,
  `jam_masuk` TIME NULL DEFAULT NULL,
  `jam_pulang` TIME NULL DEFAULT NULL,
  `is_libur` TINYINT(1) NOT NULL DEFAULT 0,
  `warna` VARCHAR(20) NOT NULL DEFAULT ''ungu'',
  `is_aktif` TINYINT(1) NOT NULL DEFAULT 1,
  `urutan` INT NOT NULL DEFAULT 0,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_kode` (`kode`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 2. shift_pola + shift_pola_hari: Shift Utama (pola mingguan, hari 0 = Minggu ... 6 = Sabtu)
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `shift_pola` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nama` VARCHAR(80) NOT NULL,
  `keterangan` VARCHAR(255) NULL DEFAULT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''Dipakai karyawan yang belum punya Shift Utama'',
  `is_aktif` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_nama` (`nama`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `shift_pola_hari` (
  `pola_id` INT NOT NULL,
  `hari` TINYINT NOT NULL COMMENT ''0 = Minggu ... 6 = Sabtu'',
  `shift_id` INT NOT NULL,
  PRIMARY KEY (`pola_id`, `hari`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 3. shift_karyawan: Shift Utama yang dipakai tiap karyawan
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `shift_karyawan` (
  `karyawan_id` INT NOT NULL,
  `pola_id` INT NOT NULL,
  `updated_by` INT NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`karyawan_id`),
  KEY `idx_pola` (`pola_id`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 4. jadwal_shift: jadwal khusus per karyawan per tanggal. Jam disalin ke sini, jadi kalau
--    jam di shift_master diubah nanti, jadwal yang sudah diatur tidak ikut berubah.
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `jadwal_shift` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `karyawan_id` INT NOT NULL,
  `tanggal` DATE NOT NULL,
  `shift_id` INT NULL DEFAULT NULL COMMENT ''NULL = jam khusus tanpa shift dasar'',
  `kode` VARCHAR(10) NOT NULL,
  `nama_shift` VARCHAR(60) NOT NULL,
  `jam_masuk` TIME NULL DEFAULT NULL,
  `jam_pulang` TIME NULL DEFAULT NULL,
  `is_libur` TINYINT(1) NOT NULL DEFAULT 0,
  `sumber` VARCHAR(20) NOT NULL DEFAULT ''manual'',
  `catatan` VARCHAR(255) NULL DEFAULT NULL,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_karyawan_tanggal` (`karyawan_id`, `tanggal`),
  KEY `idx_tanggal` (`tanggal`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 5. jadwal_shift_log: riwayat perubahan (tanggal NULL = perubahan Shift Utama)
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `jadwal_shift_log` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `karyawan_id` INT NOT NULL,
  `tanggal` DATE NULL DEFAULT NULL,
  `sebelum` VARCHAR(120) NULL DEFAULT NULL,
  `sesudah` VARCHAR(120) NULL DEFAULT NULL,
  `sumber` VARCHAR(20) NOT NULL,
  `alasan` VARCHAR(255) NULL DEFAULT NULL,
  `hitung_ulang` VARCHAR(255) NULL DEFAULT NULL COMMENT ''Perubahan status presensi akibat jadwal diubah'',
  `admin_id` INT NULL DEFAULT NULL,
  `admin_nama` VARCHAR(100) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_karyawan_tanggal` (`karyawan_id`, `tanggal`),
  KEY `idx_created` (`created_at`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 6. presensi: jadwal yang berlaku saat absen + hasil hitungan (NULL = absen sebelum fitur ini)
-- ---------------------------------------------------------------------------
SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'jadwal_masuk');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `jadwal_masuk` TIME NULL DEFAULT NULL', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'jadwal_pulang');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `jadwal_pulang` TIME NULL DEFAULT NULL', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'nama_shift');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `nama_shift` VARCHAR(60) NULL DEFAULT NULL', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'menit_terlambat');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `menit_terlambat` INT NULL DEFAULT NULL', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'status_pulang');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `status_pulang` VARCHAR(20) NULL DEFAULT NULL COMMENT ''Pulang Cepat / NULL''', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'presensi' AND COLUMN_NAME = 'menit_pulang_cepat');
SET @q := IF(@ada = 0, 'ALTER TABLE `presensi` ADD COLUMN `menit_pulang_cepat` INT NULL DEFAULT NULL', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 7. Data awal (hanya kalau shift_master masih kosong). Hasilnya sama dengan aturan absen sebelum fitur ini:
--    - Karyawan Tetap (jam jadwal kosong / 08:00) → pola "Kantor Standar":
--      Sen–Kam 08:00–16:15, Jum 08:00–16:00, Sab 08:00–12:00, Minggu Libur. Pola ini juga jadi pola default.
--    - Karyawan lain (Livestreamer, atau Tetap dengan jam jadwal sendiri) → shift & pola "Shift HH:MM–HH:MM"
--      per kombinasi jam jadwal lama, berlaku setiap hari termasuk Minggu (jam masuk kosong = 08:00).
-- ---------------------------------------------------------------------------
SET @baru := (SELECT COUNT(*) = 0 FROM `shift_master`);

INSERT INTO `shift_master` (`kode`, `nama`, `jam_masuk`, `jam_pulang`, `is_libur`, `warna`, `urutan`)
SELECT 'R', 'Reguler', '08:00:00', '16:15:00', 0, 'ungu', 1 FROM DUAL WHERE @baru
UNION ALL SELECT 'RJ', 'Reguler Jumat', '08:00:00', '16:00:00', 0, 'biru', 2 FROM DUAL WHERE @baru
UNION ALL SELECT 'RS', 'Reguler Sabtu', '08:00:00', '12:00:00', 0, 'hijau', 3 FROM DUAL WHERE @baru
UNION ALL SELECT 'L', 'Libur', NULL, NULL, 1, 'abu', 99 FROM DUAL WHERE @baru;

INSERT INTO `shift_pola` (`nama`, `keterangan`, `is_default`)
SELECT 'Kantor Standar', 'Sen-Kam 08:00-16:15, Jum 08:00-16:00, Sab 08:00-12:00, Minggu libur', 1 FROM DUAL WHERE @baru;
SET @pola_kantor := (SELECT `id` FROM `shift_pola` WHERE `nama` = 'Kantor Standar' LIMIT 1);

INSERT INTO `shift_pola_hari` (`pola_id`, `hari`, `shift_id`)
SELECT @pola_kantor, h.hari, m.id
FROM (SELECT 0 AS hari, 'L' AS kode UNION ALL SELECT 1, 'R' UNION ALL SELECT 2, 'R' UNION ALL SELECT 3, 'R'
      UNION ALL SELECT 4, 'R' UNION ALL SELECT 5, 'RJ' UNION ALL SELECT 6, 'RS') h
JOIN `shift_master` m ON m.kode = h.kode
WHERE @baru;

-- Kombinasi jam jadwal lama selain jam kantor biasa.
DROP TEMPORARY TABLE IF EXISTS `tmp_jadwal_lama`;
CREATE TEMPORARY TABLE `tmp_jadwal_lama` AS
SELECT x.masuk, x.pulang, ROW_NUMBER() OVER (ORDER BY x.masuk, x.pulang) AS rn
FROM (
  SELECT DISTINCT COALESCE(`jam_jadwal_masuk`, '08:00:00') AS masuk, `jam_jadwal_pulang` AS pulang
  FROM `karyawan`
  WHERE NOT (COALESCE(`jenis_jadwal`, '') IN ('', 'Tetap') AND (`jam_jadwal_masuk` IS NULL OR `jam_jadwal_masuk` = '08:00:00'))
) x
WHERE @baru;

INSERT INTO `shift_master` (`kode`, `nama`, `jam_masuk`, `jam_pulang`, `is_libur`, `warna`, `urutan`)
SELECT CONCAT('S', t.rn),
       CONCAT('Shift ', TIME_FORMAT(t.masuk, '%H:%i'), IF(t.pulang IS NULL, '', CONCAT('-', TIME_FORMAT(t.pulang, '%H:%i')))),
       t.masuk, t.pulang, 0,
       ELT(1 + MOD(t.rn - 1, 6), 'oranye', 'pink', 'tosca', 'kuning', 'merah', 'biru'),
       10 + t.rn
FROM `tmp_jadwal_lama` t;

INSERT INTO `shift_pola` (`nama`, `keterangan`)
SELECT m.nama, 'Setiap hari (dibuat otomatis dari jam jadwal lama karyawan)'
FROM `tmp_jadwal_lama` t JOIN `shift_master` m ON m.kode = CONCAT('S', t.rn);

INSERT INTO `shift_pola_hari` (`pola_id`, `hari`, `shift_id`)
SELECT p.id, h.hari, m.id
FROM `tmp_jadwal_lama` t
JOIN `shift_master` m ON m.kode = CONCAT('S', t.rn)
JOIN `shift_pola` p ON p.nama = m.nama
CROSS JOIN (SELECT 0 AS hari UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6) h;

INSERT INTO `shift_karyawan` (`karyawan_id`, `pola_id`)
SELECT k.id,
       CASE
         WHEN COALESCE(k.jenis_jadwal, '') IN ('', 'Tetap') AND (k.jam_jadwal_masuk IS NULL OR k.jam_jadwal_masuk = '08:00:00') THEN @pola_kantor
         ELSE (SELECT p.id
                 FROM `tmp_jadwal_lama` t
                 JOIN `shift_master` m ON m.kode = CONCAT('S', t.rn)
                 JOIN `shift_pola` p ON p.nama = m.nama
                WHERE t.masuk = COALESCE(k.jam_jadwal_masuk, '08:00:00') AND t.pulang <=> k.jam_jadwal_pulang
                LIMIT 1)
       END
FROM `karyawan` k
WHERE @baru;

DROP TEMPORARY TABLE IF EXISTS `tmp_jadwal_lama`;
