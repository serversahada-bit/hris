-- Migrasi fitur Kelola User & hak akses menu HRIS (Super Admin -> Admin -> Staff)
-- Jalankan file ini di MySQL/MariaDB (mis. via phpMyAdmin > Import, atau `mysql -u root -p < sql/akses_user.sql`)
-- Nama database mengikuti DB_NAME di environment.
-- dashboard-hris juga menjalankan migrasi ini otomatis (ensureAksesTables) saat login / membuka halaman.
-- Hanya tabel admins (user HRIS). Tabel karyawan & aplikasi absen-main tidak tersentuh.

CREATE DATABASE IF NOT EXISTS `default` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `default`;

-- is_aktif    : 0 = dinonaktifkan (tidak bisa login, sesi langsung gugur). User tidak pernah dihapus.
-- akses_penuh : khusus role Admin. 1 = semua menu (default), 0 = hanya menu yang dicentang Super Admin.
-- sesi_versi  : naik saat password di-reset / akun dinonaktifkan, sehingga cookie login lama tidak berlaku.
ALTER TABLE admins
  ADD COLUMN is_aktif TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN akses_penuh TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN sesi_versi INT NOT NULL DEFAULT 0,
  ADD COLUMN created_by INT NULL,
  ADD COLUMN updated_at DATETIME NULL;

-- Menu yang dicentang untuk Staff, dan untuk Admin yang akses_penuh = 0. menu_key = kunci di src/lib/menus.ts.
CREATE TABLE IF NOT EXISTS admin_menu_akses (
  admin_id INT NOT NULL,
  menu_key VARCHAR(50) NOT NULL,
  PRIMARY KEY (admin_id, menu_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Role diatur manual di DB (kolom role, teks bebas, huruf besar/kecil diabaikan):
--   'Super Admin' = semua menu + kelola Admin & Staff (hanya CEO)
--   'Admin'       = kelola Staff; menu penuh kecuali dibatasi Super Admin
--   'Staff'       = hanya menu yang dicentang
--   nilai lain    = diperlakukan sebagai Staff
-- Contoh (sesuaikan email):
-- UPDATE admins SET role = 'Admin' WHERE email IN ('nurul@hc.com', 't@t.com');
-- UPDATE admins SET role = 'Super Admin' WHERE email = 'ceo@shd.com';

-- Darurat (mis. lupa password Super Admin): isi password polos langsung, akan otomatis di-hash saat login berikutnya.
-- UPDATE admins SET password = 'passwordSementara', sesi_versi = sesi_versi + 1 WHERE email = 'ceo@shd.com';
