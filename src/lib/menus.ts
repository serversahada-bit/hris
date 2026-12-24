// Daftar menu HRIS: satu sumber untuk sidebar, checklist Kelola User, dan cek akses halaman/action.
// Dipakai di server dan client, jadi jangan import modul server di sini.

export type Role = "super_admin" | "admin" | "staff";

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  staff: "Staff",
};

/** Nilai kolom admins.role ditulis manual di DB; role tak dikenal diperlakukan sebagai Staff (tanpa menu kecuali yang dicentang). */
export function normalizeRole(raw: string | null | undefined): Role {
  const value = String(raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (value === "superadmin") return "super_admin";
  if (value === "admin") return "admin";
  return "staff";
}

export type MenuKey =
  | "dashboard"
  | "karyawan"
  | "hr_struktur"
  | "kehadiran"
  | "kehadiran_export"
  | "kehadiran_export_v2"
  | "jadwal_shift"
  | "lokasi_kantor"
  | "mengaji"
  | "ranking"
  | "nilai_badge"
  | "pengaturan_badge"
  | "izin"
  | "cuti_tahunan"
  | "lembur"
  | "kelola_user"
  | "master_data"
  | "settings"
  | "peraturan_perusahaan"
  | "legal"
  | "legalitas"
  | "pengumuman_hc"
  | "ucapan_ultah"
  | "notifikasi"
  | "inventaris_hc"
  | "ruang_meeting";

export type MenuDef = {
  key: MenuKey;
  label: string;
  icon: string;
  href: string;
  /** Segmen URL pertama yang termasuk menu ini (mis. /detail/12 ikut Data Karyawan). */
  segments: string[];
  section: "menu" | "support";
  /** Dashboard & Settings: selalu ada untuk semua user, tidak masuk checklist. */
  selalu?: boolean;
  /** Tidak tampil di sidebar (halaman hanya dibuka lewat URL), tapi tetap dikunci lewat checklist. */
  tersembunyi?: boolean;
  /** Tidak bisa dicentang untuk Staff. */
  bukanStaff?: boolean;
  /**
   * Izin tambahan di dalam menu lain (mis. tombol Export Excel di Kehadiran): bukan item sidebar,
   * tampil menjorok di bawah menu induknya di checklist, dan hanya berlaku kalau menu induk juga dicentang.
   */
  induk?: MenuKey;
};

export const MENUS: MenuDef[] = [
  { key: "dashboard", label: "Dashboard", icon: "grid_view", href: "/dashboard", segments: ["dashboard"], section: "menu", selalu: true },
  { key: "karyawan", label: "Data Karyawan", icon: "group", href: "/karyawan", segments: ["karyawan", "detail"], section: "menu" },
  { key: "hr_struktur", label: "Struktur & Approval", icon: "account_tree", href: "/hr_struktur", segments: ["hr_struktur"], section: "menu" },
  { key: "kehadiran", label: "Kehadiran", icon: "fact_check", href: "/kehadiran", segments: ["kehadiran", "setting_shift_streamer"], section: "menu" },
  { key: "kehadiran_export", label: "Export Excel", icon: "download", href: "/kehadiran", segments: [], section: "menu", induk: "kehadiran" },
  { key: "kehadiran_export_v2", label: "Export Excel V.2", icon: "table_view", href: "/kehadiran", segments: [], section: "menu", induk: "kehadiran" },
  { key: "jadwal_shift", label: "Jadwal Shift", icon: "edit_calendar", href: "/jadwal_shift", segments: ["jadwal_shift"], section: "menu" },
  { key: "lokasi_kantor", label: "Lokasi Kantor", icon: "location_on", href: "/lokasi_kantor", segments: ["lokasi_kantor"], section: "menu" },
  { key: "mengaji", label: "Mengaji Harian", icon: "auto_stories", href: "/mengaji_monitor", segments: ["mengaji_monitor", "mengaji"], section: "menu" },
  { key: "ranking", label: "Ranking Absen", icon: "emoji_events", href: "/ranking", segments: ["ranking"], section: "menu" },
  { key: "nilai_badge", label: "Nilai Badge", icon: "workspace_premium", href: "/nilai_badge", segments: ["nilai_badge"], section: "menu" },
  { key: "pengaturan_badge", label: "Pengaturan Badge", icon: "tune", href: "/nilai_badge/pengaturan", segments: [], section: "menu", induk: "nilai_badge" },
  { key: "izin", label: "Izin & Cuti", icon: "event_busy", href: "/izin", segments: ["izin"], section: "menu" },
  { key: "cuti_tahunan", label: "Data Cuti", icon: "calendar_month", href: "/cuti_tahunan", segments: ["cuti_tahunan"], section: "menu" },
  { key: "lembur", label: "Lembur", icon: "schedule", href: "/riwayat_lembur", segments: ["riwayat_lembur", "lembur", "approval_lembur"], section: "menu" },
  { key: "kelola_user", label: "Kelola User", icon: "manage_accounts", href: "/kelola_user", segments: ["kelola_user"], section: "menu", bukanStaff: true },
  { key: "master_data", label: "Master Data", icon: "database", href: "/master_data", segments: ["master_data"], section: "menu", bukanStaff: true },
  { key: "settings", label: "Settings", icon: "settings", href: "/settings", segments: ["settings"], section: "menu", selalu: true },
  { key: "peraturan_perusahaan", label: "Aturan Perusahaan", icon: "gavel", href: "/peraturan_perusahaan", segments: ["peraturan_perusahaan"], section: "support" },
  { key: "legal", label: "Legal", icon: "balance", href: "/legal", segments: ["legal"], section: "support" },
  { key: "legalitas", label: "Pengajuan Legalitas", icon: "verified", href: "/legalitas", segments: ["legalitas"], section: "support" },
  { key: "pengumuman_hc", label: "Pengumuman HC", icon: "campaign", href: "/pengumuman_hc", segments: ["pengumuman_hc"], section: "support" },
  { key: "ucapan_ultah", label: "Ucapan Ultah Otomatis", icon: "cake", href: "/ucapan_ultah", segments: ["ucapan_ultah"], section: "support" },
  { key: "notifikasi", label: "Kirim Notifikasi", icon: "notifications_active", href: "/notifikasi", segments: ["notifikasi"], section: "support", tersembunyi: true },
  { key: "inventaris_hc", label: "Inventaris HC", icon: "inventory_2", href: "/inventaris_hc", segments: ["inventaris_hc"], section: "support" },
  { key: "ruang_meeting", label: "Ruang Meeting", icon: "meeting_room", href: "/ruang_meeting", segments: ["ruang_meeting"], section: "support" },
];

const MENU_KEYS = new Set<string>(MENUS.map((m) => m.key));

export function isMenuKey(value: string): value is MenuKey {
  return MENU_KEYS.has(value);
}

/** Menu yang bisa dicentang di Kelola User (Dashboard & Settings selalu ada). */
export const MENU_CHECKLIST = MENUS.filter((m) => !m.selalu);

/** Menu yang boleh dicentang untuk role tertentu. */
export function menuBolehUntuk(role: Role): MenuDef[] {
  return MENU_CHECKLIST.filter((m) => role !== "staff" || !m.bukanStaff);
}

/** Label lengkap untuk ringkasan, mis. "Kehadiran: Export Excel". */
export function labelLengkap(menu: MenuDef) {
  const induk = menu.induk ? MENUS.find((m) => m.key === menu.induk) : undefined;
  return induk ? `${induk.label}: ${menu.label}` : menu.label;
}

/** Buang izin tambahan yang menu induknya tidak ada di daftar. */
export function rapikanIzinTambahan(keys: MenuKey[]): MenuKey[] {
  const ada = new Set(keys);
  return keys.filter((k) => {
    const induk = MENUS.find((m) => m.key === k)?.induk;
    return !induk || ada.has(induk);
  });
}

/** Menu pemilik URL ini, berdasarkan segmen pertama path. */
export function menuForPath(pathname: string): MenuDef | undefined {
  const segment = pathname.split("/").filter(Boolean)[0] ?? "";
  return MENUS.find((m) => m.segments.includes(segment));
}
