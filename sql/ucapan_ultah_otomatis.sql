-- Migrasi fitur Ucapan Ultah Otomatis (HRIS menu "Ucapan Ultah Otomatis").
-- Cara pakai: pilih database aplikasi (mis. di phpMyAdmin klik nama database-nya), lalu Import / jalankan file ini.
-- Aman dijalankan lebih dari sekali. dashboard-hris juga membuat tabel ini otomatis (ensureUcapanUltahTables)
-- saat menu dibuka atau cron berjalan.
--
-- Cara kerja: cron /api/cron/push-pengumuman (Scheduled Task Coolify tiap 5 menit) mulai jam 05:00 WIB memasukkan
-- ucapan setiap pengirim aktif ke tabel ucapan_ultah (tabel yang sudah dipakai kartu ultah di Timeline Great),
-- untuk setiap karyawan aktif yang berulang tahun hari itu. Tidak ada perubahan pada tabel ucapan_ultah.

-- Karyawan yang otomatis mengucapkan (satu baris per karyawan).
CREATE TABLE IF NOT EXISTS `ucapan_ultah_otomatis` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `karyawan_id` INT NOT NULL,
  `komentar` VARCHAR(200) NOT NULL,
  `is_aktif` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_by` INT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_karyawan` (`karyawan_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Riwayat & penanda: satu baris per pengirim × penerima × tahun, supaya ucapan tidak pernah dobel
-- dan ucapan yang dihapus admin tidak dikirim ulang. status: proses / terkirim / dilewati / dihapus.
CREATE TABLE IF NOT EXISTS `ucapan_ultah_otomatis_log` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `pengirim_id` INT NOT NULL,
  `penerima_id` INT NOT NULL,
  `tahun` INT NOT NULL,
  `tanggal` DATE NOT NULL,
  `status` VARCHAR(20) NOT NULL,
  `ucapan_id` BIGINT NULL DEFAULT NULL,
  `komentar` VARCHAR(200) NULL DEFAULT NULL,
  `keterangan` VARCHAR(255) NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_pengirim_penerima_tahun` (`pengirim_id`, `penerima_id`, `tahun`),
  KEY `idx_tanggal` (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
