-- Migrasi fitur Nilai Badge KPI (HRIS menu Nilai Badge & Pengaturan Badge, dibaca Great /report_karyawan).
-- Cara pakai: pilih database aplikasi (mis. di phpMyAdmin klik nama database-nya), lalu Import / jalankan file ini.
-- Aman dijalankan lebih dari sekali: tabel/kolom yang sudah ada dilewati, pengaturan ditimpa dengan isi di bawah.
-- dashboard-hris juga menjalankan struktur ini otomatis (ensureBadgeKpiTables) saat halaman Nilai Badge dibuka.
-- Data badge lama dari Excel (kpi_badge tanpa skor) TIDAK diubah oleh file ini.

-- ---------------------------------------------------------------------------
-- 1. kpi_badge: hasil badge per karyawan per bulan (tabel sudah ada di production)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `kpi_badge` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `karyawan_id` INT NOT NULL,
  `periode` CHAR(7) NOT NULL COMMENT 'Format YYYY-MM, contoh 2026-11',
  `badge` VARCHAR(50) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_karyawan_periode` (`karyawan_id`, `periode`),
  KEY `idx_periode` (`periode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- skor NULL = badge lama dari Excel; warna = kunci palet; notif_at = push "badge sudah keluar" terkirim.
SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'skor');
SET @q := IF(@ada = 0, 'ALTER TABLE `kpi_badge` ADD COLUMN `skor` DECIMAL(12,2) NULL DEFAULT NULL COMMENT ''NULL = badge lama dari Excel'' AFTER `badge`', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'warna');
SET @q := IF(@ada = 0, 'ALTER TABLE `kpi_badge` ADD COLUMN `warna` VARCHAR(20) NULL DEFAULT NULL AFTER `skor`', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'notif_at');
SET @q := IF(@ada = 0, 'ALTER TABLE `kpi_badge` ADD COLUMN `notif_at` DATETIME NULL DEFAULT NULL AFTER `warna`', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'updated_by');
SET @q := IF(@ada = 0, 'ALTER TABLE `kpi_badge` ADD COLUMN `updated_by` INT NULL DEFAULT NULL AFTER `notif_at`', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Skor boleh di atas 100, kolom skor lama yang lebih sempit diperlebar.
SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge' AND COLUMN_NAME = 'skor' AND NUMERIC_PRECISION < 12);
SET @q := IF(@ada > 0, 'ALTER TABLE `kpi_badge` MODIFY COLUMN `skor` DECIMAL(12,2) NULL DEFAULT NULL COMMENT ''NULL = badge lama dari Excel''', 'DO 0');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- Badge lama dari Excel diberi warna yang selama ini dipakai Great (yang tidak cocok tetap NULL = abu-abu).
UPDATE `kpi_badge`
SET `warna` = CASE LOWER(TRIM(`badge`))
  WHEN 'platinum' THEN 'ungu'
  WHEN 'gold' THEN 'emas'
  WHEN 'silver' THEN 'perak'
  WHEN 'bronze' THEN 'perunggu'
  WHEN 'di bawah standar' THEN 'merah'
END
WHERE `warna` IS NULL AND `skor` IS NULL
  AND LOWER(TRIM(`badge`)) IN ('platinum', 'gold', 'silver', 'bronze', 'di bawah standar');

-- Tabel baru memakai collation yang sama dengan kpi_badge (production: utf8mb4_0900_ai_ci),
-- supaya gabungan kolom periode antar-tabel tidak error "Illegal mix of collations".
SET @coll := (SELECT TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_badge');
SET @opsi := IF(@coll LIKE 'utf8mb4\_%', CONCAT('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=', @coll), 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

-- ---------------------------------------------------------------------------
-- 2. kpi_nilai: nilai Kinerja/Marketing/Perilaku per karyawan per bulan (4 desimal),
--    plus bobot yang dikunci untuk karyawan itu di bulan itu.
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `kpi_nilai` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `karyawan_id` INT NOT NULL,
  `periode` CHAR(7) NOT NULL,
  `kinerja` DECIMAL(12,4) NULL DEFAULT NULL,
  `marketing` DECIMAL(12,4) NULL DEFAULT NULL,
  `perilaku` DECIMAL(12,4) NULL DEFAULT NULL,
  `kelompok` VARCHAR(20) NULL DEFAULT NULL COMMENT ''Pangkat untuk bobot & batas badge; Lainnya = kosong/di luar daftar'',
  `organisasi_bobot` VARCHAR(50) NULL DEFAULT NULL COMMENT ''NULL = bobot cadangan (Semua Organisasi)'',
  `bobot_kinerja` DECIMAL(5,2) NULL DEFAULT NULL,
  `bobot_marketing` DECIMAL(5,2) NULL DEFAULT NULL,
  `bobot_perilaku` DECIMAL(5,2) NULL DEFAULT NULL,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_karyawan_periode` (`karyawan_id`, `periode`),
  KEY `idx_periode` (`periode`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 3. kpi_badge_pengaturan: pengaturan yang sedang berlaku (satu baris, id = 1, JSON)
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `kpi_badge_pengaturan` (
  `id` TINYINT NOT NULL,
  `isi` TEXT NOT NULL,
  `updated_by` INT NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 4. kpi_badge_periode: salinan pengaturan per bulan, dibuat otomatis saat nilai pertama bulan itu disimpan.
-- ---------------------------------------------------------------------------
SET @q := CONCAT('CREATE TABLE IF NOT EXISTS `kpi_badge_periode` (
  `periode` CHAR(7) NOT NULL,
  `isi` TEXT NOT NULL,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`periode`)
) ', @opsi);
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;

-- ---------------------------------------------------------------------------
-- 5. Isi Pengaturan Badge (disalin dari local, 2026-12-10).
--    Nilai Maks K/M/P = 100.
--    Badge & skor minimal per Pangkat (Platinum / Gold / Silver / Bronze / Di Bawah Standar):
--      Staff 110/100/80/60/0, Koordinator 110/100/85/65/0, SPV 110/100/90/70/0,
--      Manager 110/100/95/75/0, Lainnya (pangkat kosong) 90/80/70/60/0.
--    Bobot K/M/P Semua Organisasi: Staff 85/5/10, Koordinator 80/10/10, SPV 75/15/10, Manager 70/20/10, Lainnya 50/30/20.
--    Bobot K/M/P organisasi Marketing: Staff 70/20/10, Koordinator 65/25/10, SPV 60/30/10, Manager 55/35/10.
--    Nama organisasi "Marketing" harus sama dengan nama di Master Data production (huruf besar/kecil bebas).
-- ---------------------------------------------------------------------------
REPLACE INTO `kpi_badge_pengaturan` (`id`, `isi`, `updated_by`) VALUES (1, '{"maks":{"kinerja":100,"marketing":100,"perilaku":100},"tingkat":[{"nama":"Platinum","warna":"ungu"},{"nama":"Gold","warna":"emas"},{"nama":"Silver","warna":"perak"},{"nama":"Bronze","warna":"perunggu"},{"nama":"Di Bawah Standar","warna":"merah"}],"batas":{"Staff":[110,100,80,60,0],"Koordinator":[110,100,85,65,0],"SPV":[110,100,90,70,0],"Manager":[110,100,95,75,0],"Lainnya":[90,80,70,60,0]},"bobot":{"Staff":{"kinerja":85,"marketing":5,"perilaku":10},"Koordinator":{"kinerja":80,"marketing":10,"perilaku":10},"SPV":{"kinerja":75,"marketing":15,"perilaku":10},"Manager":{"kinerja":70,"marketing":20,"perilaku":10},"Lainnya":{"kinerja":50,"marketing":30,"perilaku":20}},"bobotOrganisasi":[{"organisasi":"Marketing","bobot":{"Staff":{"kinerja":70,"marketing":20,"perilaku":10},"Koordinator":{"kinerja":65,"marketing":25,"perilaku":10},"SPV":{"kinerja":60,"marketing":30,"perilaku":10},"Manager":{"kinerja":55,"marketing":35,"perilaku":10}}}]}', NULL);
