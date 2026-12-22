// Aturan "siapa yang berulang tahun di tanggal ini". Murni (tanpa DB), aman dipakai di server maupun client.
// Salinan yang sama ada di absen-main src/lib/ulangTahun.ts (kartu ultah di Timeline dashboard Great):
// kalau aturan diubah, ubah kedua repo bersamaan supaya ucapan otomatis masuk di hari yang sama dengan kartunya.

/** Bulan & tanggal dari karyawan.tanggal_lahir (VARCHAR "YYYY-MM-DD"); null kalau kosong / 0000-00-00 / format lain. */
export function bulanTanggalLahir(tanggalLahir: unknown): { bulan: number; tanggal: number } | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(tanggalLahir ?? "").trim());
  if (!match) return null;
  const bulan = Number(match[2]);
  const tanggal = Number(match[3]);
  if (bulan < 1 || bulan > 12 || tanggal < 1 || tanggal > 31) return null;
  return { bulan, tanggal };
}

function tahunKabisat(tahun: number) {
  return (tahun % 4 === 0 && tahun % 100 !== 0) || tahun % 400 === 0;
}

/**
 * True kalau `ymd` (YYYY-MM-DD, tanggal WIB) adalah hari ulang tahun pemilik `tanggalLahir`.
 * Lahir 29 Februari: di tahun bukan kabisat dirayakan 28 Februari.
 */
export function ulangTahunPada(tanggalLahir: unknown, ymd: string): boolean {
  const lahir = bulanTanggalLahir(tanggalLahir);
  if (!lahir) return false;
  const [tahun, bulan, tanggal] = ymd.slice(0, 10).split("-").map(Number);
  if (lahir.bulan === bulan && lahir.tanggal === tanggal) return true;
  return lahir.bulan === 2 && lahir.tanggal === 29 && bulan === 2 && tanggal === 28 && !tahunKabisat(tahun);
}
