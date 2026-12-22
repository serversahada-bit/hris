// Jam kirim Ucapan Ultah Otomatis per pengirim. Murni (tanpa DB), aman dipakai di server maupun client.
// Cron berjalan tiap 5 menit, jadi jam kirim dibatasi kelipatan 5 menit dan paling akhir 23:55
// (lewat dari itu harinya sudah berganti dan ucapan hari itu terlewat).

export const JAM_KIRIM_DEFAULT = "05:00";
export const LANGKAH_MENIT = 5;

/** "HH:MM" dari nilai TIME MySQL ("05:00:00") atau input; null kalau bukan jam kirim yang sah. */
export function normalisasiJamKirim(value: unknown): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const jam = Number(match[1]);
  const menit = Number(match[2]);
  if (jam > 23 || menit > 59 || menit % LANGKAH_MENIT !== 0) return null;
  return `${String(jam).padStart(2, "0")}:${String(menit).padStart(2, "0")}`;
}

/** Pilihan jam (00–23) & menit (00, 05, ... 55) untuk dropdown form. */
export const PILIHAN_JAM = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
export const PILIHAN_MENIT = Array.from({ length: 60 / LANGKAH_MENIT }, (_, i) => String(i * LANGKAH_MENIT).padStart(2, "0"));
