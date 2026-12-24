// Jadwal Shift: tipe, hitungan jam, dan aturan Terlambat / Pulang Cepat.
// Dipakai di server dan client, jadi jangan import modul server di sini.
// Aturan hitung yang sama ada di absen-main src/lib/jadwalShift.ts: kalau salah satu diubah, ubah juga yang lain.

export const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const HARI_SINGKAT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
/** Urutan tampil Senin → Minggu (nilai = indeks hari, 0 = Minggu). */
export const URUT_HARI = [1, 2, 3, 4, 5, 6, 0];

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

/** Toleransi terlambat: absen sebelum jadwal + 1 menit masih Tepat Waktu (sama untuk semua shift). */
export const TOLERANSI_TERLAMBAT_DETIK = 60;

export const WARNA_SHIFT = {
  ungu: { label: "Ungu", sel: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200", solid: "bg-violet-600 text-white", argb: "FFEDE9FE" },
  biru: { label: "Biru", sel: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200", solid: "bg-sky-600 text-white", argb: "FFE0F2FE" },
  hijau: { label: "Hijau", sel: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200", solid: "bg-emerald-600 text-white", argb: "FFD1FAE5" },
  tosca: { label: "Tosca", sel: "bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200", solid: "bg-teal-600 text-white", argb: "FFCCFBF1" },
  kuning: { label: "Kuning", sel: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200", solid: "bg-amber-500 text-white", argb: "FFFEF3C7" },
  oranye: { label: "Oranye", sel: "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200", solid: "bg-orange-500 text-white", argb: "FFFFEDD5" },
  merah: { label: "Merah", sel: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200", solid: "bg-rose-600 text-white", argb: "FFFFE4E6" },
  pink: { label: "Pink", sel: "bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200", solid: "bg-pink-600 text-white", argb: "FFFCE7F3" },
  abu: { label: "Abu-abu", sel: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300", solid: "bg-slate-500 text-white", argb: "FFF1F5F9" },
} as const;
export type WarnaShift = keyof typeof WARNA_SHIFT;
export const DAFTAR_WARNA = Object.keys(WARNA_SHIFT) as WarnaShift[];

export function warnaShift(w: string | null | undefined) {
  return WARNA_SHIFT[(w && w in WARNA_SHIFT ? w : "abu") as WarnaShift];
}

export type ShiftMaster = {
  id: number;
  kode: string;
  nama: string;
  masuk: string | null;
  pulang: string | null;
  libur: boolean;
  warna: string;
  aktif: boolean;
  urutan: number;
};

export type PolaShift = {
  id: number;
  nama: string;
  keterangan: string;
  isDefault: boolean;
  aktif: boolean;
  /** shift_master.id per hari (0 = Minggu ... 6 = Sabtu). */
  hari: Record<number, number | null>;
  jumlahKaryawan: number;
};

/**
 * Sumber jadwal satu tanggal:
 * - tanggal : diatur khusus untuk tanggal itu (jadwal_shift)
 * - utama   : dari Shift Utama (pola mingguan) karyawan
 * - default : karyawan belum punya Shift Utama → pola default, atau jam jadwal lama di data karyawan
 */
export type SumberJadwal = "tanggal" | "utama" | "default";

export type JadwalHari = {
  sumber: SumberJadwal;
  shiftId: number | null;
  kode: string;
  nama: string;
  masuk: string | null;
  pulang: string | null;
  libur: boolean;
  /** Jam berbeda dari jam bawaan shift-nya (diubah khusus untuk tanggal itu). */
  khusus: boolean;
  warna: string;
  catatan: string | null;
};

// ---- Jam ----

/** "HH:MM[:SS]" → detik dari 00:00; null untuk kosong / 00:00:00 (dianggap belum diisi, sama seperti aplikasi absen). */
export function keDetik(t: unknown): number | null {
  if (t == null) return null;
  const m = String(t).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
  return sec > 0 ? sec : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function dariDetik(sec: number) {
  return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
}

/** "08:00:00" → "08:00"; kosong → "". */
export function jamPendek(t: unknown) {
  const s = keDetik(t);
  return s === null ? "" : dariDetik(s).slice(0, 5);
}

/** Isian jam dari form/Excel ("8:00", "08.00", "08:00:00") → "HH:MM:00"; null kalau tidak sah. */
export function normalJam(input: unknown): string | null {
  const m = String(input ?? "").trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}:00`;
}

/** Geser jam sekian menit; null kalau keluar dari hari yang sama (shift lewat tengah malam belum didukung). */
export function geserJam(t: string | null, menit: number): string | null {
  const s = keDetik(t);
  if (s === null) return null;
  const hasil = s + menit * 60;
  if (hasil <= 0 || hasil >= 86400) return null;
  return dariDetik(hasil);
}

/** Pesan salah untuk pasangan jam masuk/pulang, null kalau sah. Jam pulang boleh kosong. */
export function cekPasanganJam(masuk: string | null, pulang: string | null): string | null {
  if (!masuk) return "Jam masuk wajib diisi.";
  if (pulang && (keDetik(pulang) ?? 0) <= (keDetik(masuk) ?? 0)) {
    return "Jam pulang harus setelah jam masuk (shift lewat tengah malam belum didukung).";
  }
  return null;
}

export function teksJam(masuk: string | null, pulang: string | null) {
  if (!masuk) return "-";
  return pulang ? `${jamPendek(masuk)}–${jamPendek(pulang)}` : jamPendek(masuk);
}

export function teksJadwal(j: Pick<JadwalHari, "nama" | "masuk" | "pulang" | "libur"> | null | undefined) {
  if (!j) return "-";
  if (j.libur) return j.nama || "Libur";
  return `${j.nama} ${teksJam(j.masuk, j.pulang)}`;
}

/** Dua jadwal sama isinya (shift & jam)? */
export function jadwalSama(a: Pick<JadwalHari, "shiftId" | "masuk" | "pulang" | "libur">, b: Pick<JadwalHari, "shiftId" | "masuk" | "pulang" | "libur">) {
  if (a.libur || b.libur) return a.libur === b.libur && a.shiftId === b.shiftId;
  return a.shiftId === b.shiftId && keDetik(a.masuk) === keDetik(b.masuk) && keDetik(a.pulang) === keDetik(b.pulang);
}

// ---- Aturan status ----

export type HasilMasuk = { status: "Tepat Waktu" | "Terlambat"; menitTerlambat: number | null };

/** Status absen masuk terhadap jadwal. Tanpa jadwal masuk (Libur) = hadir biasa (Tepat Waktu). */
export function hitungMasuk(jadwalMasuk: unknown, jamMasuk: unknown): HasilMasuk {
  const j = keDetik(jadwalMasuk);
  const m = keDetik(jamMasuk);
  if (j === null || m === null) return { status: "Tepat Waktu", menitTerlambat: null };
  if (m >= j + TOLERANSI_TERLAMBAT_DETIK) return { status: "Terlambat", menitTerlambat: Math.floor((m - j) / 60) };
  return { status: "Tepat Waktu", menitTerlambat: 0 };
}

export type HasilPulang = { statusPulang: "Pulang Cepat" | null; menitPulangCepat: number | null };

/** Pulang sebelum jam pulang shift = Pulang Cepat (tanpa toleransi). Tanpa jam pulang shift / belum absen pulang = tidak dinilai. */
export function hitungPulang(jadwalPulang: unknown, jamPulang: unknown): HasilPulang {
  const j = keDetik(jadwalPulang);
  const p = keDetik(jamPulang);
  if (j === null || p === null) return { statusPulang: null, menitPulangCepat: null };
  if (p < j) return { statusPulang: "Pulang Cepat", menitPulangCepat: Math.ceil((j - p) / 60) };
  return { statusPulang: null, menitPulangCepat: 0 };
}

/** Selisih kedatangan terhadap jam masuk shift, dalam menit (positif = lebih awal). null kalau tidak ada jadwal masuk. */
export function selisihDatangMenit(jadwalMasuk: unknown, jamMasuk: unknown): number | null {
  const j = keDetik(jadwalMasuk);
  const m = keDetik(jamMasuk);
  if (j === null || m === null) return null;
  return Math.floor((j - m) / 60);
}

export function teksSelisihDatang(menit: number | null) {
  if (menit === null) return "Tanpa jadwal";
  if (menit > 0) return `${menit} menit sebelum shift`;
  if (menit === 0) return "Tepat jam shift";
  return `${-menit} menit setelah shift`;
}

// ---- Tanggal ----

export const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const isBulan = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Hari (0 = Minggu) dari YYYY-MM-DD, tidak terpengaruh timezone. */
export function hariDariYmd(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function tambahHari(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10);
}

export function rentangTanggal(mulai: string, sampai: string, maks = 400) {
  const out: string[] = [];
  for (let t = mulai; t <= sampai && out.length < maks; t = tambahHari(t, 1)) out.push(t);
  return out;
}

/** Senin pada minggu tanggal itu. */
export function seninDari(ymd: string) {
  const h = hariDariYmd(ymd);
  return tambahHari(ymd, h === 0 ? -6 : 1 - h);
}

export function tanggalDalamBulan(bulan: string) {
  const [y, m] = bulan.split("-").map(Number);
  const akhir = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return rentangTanggal(`${bulan}-01`, `${bulan}-${pad(akhir)}`);
}

export function geserBulan(bulan: string, n: number) {
  const [y, m] = bulan.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function labelBulan(bulan: string) {
  const [y, m] = bulan.split("-").map(Number);
  return `${BULAN[m - 1] ?? ""} ${y}`;
}

/** "Sen, 12 Des 2026" */
export function labelTanggal(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${HARI_SINGKAT[hariDariYmd(ymd)]}, ${d} ${(BULAN[m - 1] ?? "").slice(0, 3)} ${y}`;
}

export const LABEL_SUMBER: Record<string, string> = {
  manual: "Kalender",
  massal: "Kalender (banyak sel)",
  salin: "Salin pola",
  import: "Import Excel",
  kembali: "Kembali ke Shift Utama",
  shift_utama: "Ubah Shift Utama",
};
