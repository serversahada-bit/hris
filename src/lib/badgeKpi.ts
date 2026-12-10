// Nilai Badge KPI: rumus skor, palet warna, dan validasi pengaturan.
// Dipakai di server dan client, jadi jangan import modul server di sini.
// Palet warna & rumus tampilan juga ada di absen-main src/lib/badgeKpi.ts — ubah keduanya bersamaan.

import { PANGKAT_LIST, normalisasiPangkat, type Pangkat } from "./pangkat";

export const KOMPONEN = ["kinerja", "marketing", "perilaku"] as const;
export type KomponenKey = (typeof KOMPONEN)[number];

export const KOMPONEN_LABEL: Record<KomponenKey, string> = {
  kinerja: "Kinerja",
  marketing: "Marketing",
  perilaku: "Perilaku",
};

/** Warna kartu badge di Great: HC memilih dari palet ini (teks putih tetap terbaca). */
export const WARNA_BADGE = {
  ungu: { label: "Ungu", kelas: "from-violet-600 to-indigo-600" },
  emas: { label: "Emas", kelas: "from-amber-400 to-yellow-500" },
  perak: { label: "Perak", kelas: "from-slate-400 to-slate-500" },
  perunggu: { label: "Perunggu", kelas: "from-orange-500 to-amber-700" },
  merah: { label: "Merah", kelas: "from-rose-500 to-rose-600" },
  hijau: { label: "Hijau", kelas: "from-emerald-500 to-green-600" },
  biru: { label: "Biru", kelas: "from-sky-500 to-blue-600" },
  tosca: { label: "Tosca", kelas: "from-teal-500 to-cyan-600" },
  pink: { label: "Pink", kelas: "from-pink-500 to-fuchsia-600" },
  oranye: { label: "Oranye", kelas: "from-orange-400 to-orange-600" },
  cokelat: { label: "Cokelat", kelas: "from-amber-700 to-stone-700" },
  gelap: { label: "Gelap", kelas: "from-slate-600 to-slate-800" },
} as const;
export type WarnaKey = keyof typeof WARNA_BADGE;
export const WARNA_KEYS = Object.keys(WARNA_BADGE) as WarnaKey[];
/** Badge yang warnanya tidak dikenal (mis. teks lama dari Excel di luar daftar). */
export const KELAS_WARNA_DEFAULT = "from-slate-600 to-slate-700";

export function isWarnaKey(value: unknown): value is WarnaKey {
  return typeof value === "string" && value in WARNA_BADGE;
}

/** Warna badge lama (sebelum nilai diinput di HRIS), dicocokkan dari nama tanpa peduli huruf besar/kecil. */
export const WARNA_BADGE_LAMA: Record<string, WarnaKey> = {
  platinum: "ungu",
  gold: "emas",
  silver: "perak",
  bronze: "perunggu",
  "di bawah standar": "merah",
};

export function kelasWarna(warna: string | null | undefined, namaBadge?: string | null) {
  if (isWarnaKey(warna)) return WARNA_BADGE[warna].kelas;
  const lama = WARNA_BADGE_LAMA[String(namaBadge ?? "").trim().toLowerCase()];
  return lama ? WARNA_BADGE[lama].kelas : KELAS_WARNA_DEFAULT;
}

/** Kelompok pangkat untuk bobot & batas badge. "Lainnya" = pangkat kosong / di luar daftar (mis. data lama "Leader"). */
export const KELOMPOK = [...PANGKAT_LIST, "Lainnya"] as const;
export type Kelompok = (typeof KELOMPOK)[number];

export const KELOMPOK_LABEL: Record<Kelompok, string> = {
  Staff: "Staff",
  Koordinator: "Koordinator",
  SPV: "SPV",
  Manager: "Manager",
  Lainnya: "Lainnya",
};

export function isKelompok(value: unknown): value is Kelompok {
  return typeof value === "string" && (KELOMPOK as readonly string[]).includes(value);
}

export function kelompokDariPangkat(pangkat: string | null | undefined): Kelompok {
  return normalisasiPangkat(pangkat) ?? "Lainnya";
}

export type Bobot = Record<KomponenKey, number>;

export type TingkatBadge = { nama: string; warna: WarnaKey };

export type BobotOrganisasi = { organisasi: string; bobot: Partial<Record<Pangkat, Bobot>> };

export type PengaturanBadge = {
  /** Nilai maksimum tiap komponen, sama untuk semua karyawan. */
  maks: Record<KomponenKey, number>;
  /** Nama & warna badge, urut dari tertinggi. Sama untuk semua pangkat. */
  tingkat: TingkatBadge[];
  /** Skor minimal (≥) tiap badge per kelompok pangkat, sejajar dengan `tingkat`: menurun, yang terakhir 0. */
  batas: Record<Kelompok, number[]>;
  /** Bobot cadangan ("Semua Organisasi") per kelompok pangkat. */
  bobot: Record<Kelompok, Bobot>;
  /** Bobot khusus per Organisasi × Pangkat; sel yang tidak ada ikut bobot cadangan. */
  bobotOrganisasi: BobotOrganisasi[];
};

const BOBOT_AWAL: Bobot = { kinerja: 50, marketing: 30, perilaku: 20 };
const BATAS_AWAL = [90, 80, 70, 60, 0];

export const PENGATURAN_AWAL: PengaturanBadge = {
  maks: { kinerja: 100, marketing: 100, perilaku: 100 },
  tingkat: [
    { nama: "Platinum", warna: "ungu" },
    { nama: "Gold", warna: "emas" },
    { nama: "Silver", warna: "perak" },
    { nama: "Bronze", warna: "perunggu" },
    { nama: "Di Bawah Standar", warna: "merah" },
  ],
  batas: Object.fromEntries(KELOMPOK.map((g) => [g, [...BATAS_AWAL]])) as Record<Kelompok, number[]>,
  bobot: Object.fromEntries(KELOMPOK.map((g) => [g, { ...BOBOT_AWAL }])) as Record<Kelompok, Bobot>,
  bobotOrganisasi: [],
};

export const MAKS_TINGKAT = 10;
/** Kolom kpi_badge.badge VARCHAR(50). */
export const PANJANG_NAMA_BADGE = 50;
/** Kolom karyawan.organisasi VARCHAR(50). */
export const PANJANG_ORGANISASI = 50;

export type NilaiKomponen = Record<KomponenKey, number | null>;

export function bulat2(x: number) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

/** Tepat 2 angka desimal atau kurang. */
function maks2Desimal(x: number) {
  return Math.abs(bulat2(x) - x) < 1e-9;
}

/** Nilai komponen boleh sampai 4 angka desimal (kolom kpi_nilai DECIMAL(12,4)), supaya skor sama persis dengan Excel HC. */
export const DESIMAL_NILAI = 4;

export function bulat4(x: number) {
  return Math.round(x * 10000) / 10000;
}

function maks4Desimal(x: number) {
  return Math.abs(bulat4(x) - x) < 1e-9;
}

/** "82,5" / "82.5" / " 82 " → 82.5; kosong → null; bukan angka → NaN. */
export function parseAngka(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  const s = String(raw).trim().replace(",", ".");
  if (!s) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

export function formatAngka(x: number | null | undefined, desimal = 2) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "-";
  return x.toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: desimal });
}

/** Nilai komponen: sampai 4 desimal, tanpa nol di belakang (95,6153 / 88). */
export function formatNilai(x: number | null | undefined) {
  return formatAngka(x, DESIMAL_NILAI);
}

export function formatSkor(x: number | null | undefined) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "-";
  return x.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "50/30/20" (Kinerja/Marketing/Perilaku). */
export function teksBobot(b: Bobot) {
  return KOMPONEN.map((k) => formatAngka(b[k])).join("/");
}

/**
 * Batas teknis saja (kolom DECIMAL), bukan aturan penilaian: nilai boleh melebihi Nilai Maks
 * (pencapaian di atas 100%), jadi skor juga boleh lebih dari 100.
 */
export const NILAI_INPUT_MAKS = 9_999_999;
export const SKOR_MAKS = 9_999_999;

/** Pesan error kalau nilai tidak sah; null = sah. Nilai di atas Nilai Maks tetap sah. */
export function cekNilai(label: string, nilai: number | null): string | null {
  if (nilai === null) return null;
  if (Number.isNaN(nilai)) return `${label} harus berupa angka.`;
  if (nilai < 0) return `${label} tidak boleh kurang dari 0.`;
  if (nilai > NILAI_INPUT_MAKS) return `${label} terlalu besar.`;
  if (!maks4Desimal(nilai)) return `${label} maksimal ${DESIMAL_NILAI} angka di belakang koma.`;
  return null;
}

/** Nilai melebihi Nilai Maks (pencapaian > 100%): sah, hanya ditandai supaya salah ketik mudah terlihat. */
export function diAtasMaks(nilai: number | null, maks: number) {
  return nilai !== null && !Number.isNaN(nilai) && nilai > maks;
}

// ---- Skema penilaian satu karyawan (bobot yang berlaku untuknya) ----

export type SkemaNilai = {
  kelompok: Kelompok;
  /** Baris Organisasi yang bobotnya dipakai; null = bobot cadangan (Semua Organisasi). */
  organisasi: string | null;
  bobot: Bobot;
};

const samaTeks = (a: string | null | undefined, b: string | null | undefined) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Bobot yang berlaku untuk karyawan dengan pangkat & organisasi ini: Organisasi × Pangkat, kalau tidak ada pakai cadangan. */
export function skemaKaryawan(p: PengaturanBadge, pangkat: string | null | undefined, organisasi: string | null | undefined): SkemaNilai {
  const kelompok = kelompokDariPangkat(pangkat);
  if (kelompok !== "Lainnya" && String(organisasi ?? "").trim()) {
    const baris = p.bobotOrganisasi.find((o) => samaTeks(o.organisasi, organisasi));
    const bobot = baris?.bobot[kelompok];
    if (baris && bobot) return { kelompok, organisasi: baris.organisasi, bobot: { ...bobot } };
  }
  return { kelompok, organisasi: null, bobot: { ...p.bobot[kelompok] } };
}

export function skemaSama(a: SkemaNilai, b: SkemaNilai) {
  return a.kelompok === b.kelompok && samaTeks(a.organisasi, b.organisasi) && KOMPONEN.every((k) => a.bobot[k] === b.bobot[k]);
}

/** "Staff · Marketing" / "Staff · cadangan". */
export function teksSumberBobot(s: SkemaNilai) {
  return `${KELOMPOK_LABEL[s.kelompok]} · ${s.organisasi ?? "Semua Organisasi"}`;
}

/** Komponen berbobot 0 tidak wajib diisi. */
export function wajibDiisi(bobot: Bobot, k: KomponenKey) {
  return bobot[k] > 0;
}

export function lengkap(nilai: NilaiKomponen, bobot: Bobot) {
  return KOMPONEN.every((k) => !wajibDiisi(bobot, k) || nilai[k] !== null);
}

/** Kontribusi satu komponen ke skor: nilai ÷ maks × bobot. */
export function kontribusi(nilai: number, maks: number, bobot: number) {
  return maks > 0 ? (nilai / maks) * bobot : 0;
}

/**
 * Skor akhir = Σ (nilai ÷ Nilai Maks × bobot); dengan Nilai Maks 100 sama dengan Σ (nilai × bobot%).
 * Dihitung dari nilai lengkap (sampai 4 desimal), lalu HANYA hasil akhirnya yang dibulatkan ke 2 desimal dengan pembulatan
 * biasa seperti Excel (91,745 → 91,75). Memakai bilangan bulat (BigInt) supaya pembulatan tidak meleset karena
 * pecahan biner (mis. 91,745 yang tersimpan sebagai 91,74499…).
 * null kalau ada komponen wajib yang belum diisi. 100 = semua komponen tepat di Nilai Maks; boleh lebih dari 100.
 */
export function hitungSkor(nilai: NilaiKomponen, maks: PengaturanBadge["maks"], bobot: Bobot): number | null {
  if (!lengkap(nilai, bobot)) return null;
  // skor × 100 = Σ N·B / (M·100), dengan N = nilai×10⁴, B = bobot×10², M = maks×10² (semuanya bilangan bulat).
  let pembilang = BigInt(0);
  let penyebut = BigInt(1);
  for (const k of KOMPONEN) {
    const N = BigInt(Math.round((nilai[k] ?? 0) * 10000));
    const B = BigInt(Math.round(bobot[k] * 100));
    const M = BigInt(Math.round(maks[k] * 100)) * BigInt(100);
    pembilang = pembilang * M + N * B * penyebut;
    penyebut = penyebut * M;
  }
  // Pembulatan setengah ke atas (nilai tidak pernah negatif): floor((2a + b) / 2b).
  const dua = BigInt(2);
  const skorKali100 = (dua * pembilang + penyebut) / (dua * penyebut);
  return Number(skorKali100) / 100;
}

/** Badge untuk skor yang sudah dibulatkan: tingkat tertinggi yang batasnya (untuk pangkat ini) ≤ skor. */
export function tentukanTingkat(skor: number, p: PengaturanBadge, kelompok: Kelompok): TingkatBadge & { batas: number } {
  const batas = p.batas[kelompok];
  let i = batas.findIndex((b) => skor >= b);
  if (i === -1) i = p.tingkat.length - 1;
  return { ...p.tingkat[i], batas: batas[i] };
}

/** Teks rentang, mis. "≥ 90" untuk tingkat teratas, "80 – < 90" untuk berikutnya. */
export function labelRentang(batas: number[], index: number) {
  if (index === 0) return `≥ ${formatAngka(batas[0])}`;
  return `${formatAngka(batas[index])} – < ${formatAngka(batas[index - 1])}`;
}

// ---- Validasi pengaturan ----

type Galat = { error: string };

function cekBobot(raw: unknown, konteks: string): Galat | { bobot: Bobot } {
  const obj = (raw ?? {}) as Partial<Record<KomponenKey, unknown>>;
  const bobot = {} as Bobot;
  let total = 0;
  for (const k of KOMPONEN) {
    const v = parseAngka(obj[k]);
    const label = `Bobot ${KOMPONEN_LABEL[k]} (${konteks})`;
    if (v === null || Number.isNaN(v)) return { error: `${label} wajib diisi angka.` };
    if (v < 0 || v > 100) return { error: `${label} harus 0–100%.` };
    if (!maks2Desimal(v)) return { error: `${label} maksimal 2 angka di belakang koma.` };
    bobot[k] = v;
    total += v;
  }
  if (Math.abs(bulat2(total) - 100) > 1e-9) {
    return { error: `Total bobot ${konteks} harus 100% (sekarang ${formatAngka(bulat2(total))}%).` };
  }
  return { bobot };
}

/**
 * Cek & rapikan pengaturan (dari form atau JSON di database). Mengembalikan error pertama yang ditemukan.
 * Rentang tiap pangkat selalu menerus dari 0 ke atas (tanpa batas atas, skor boleh > 100) karena tiap badge hanya punya
 * batas bawah dan yang terendah wajib 0. Total bobot tetap harus 100%.
 */
export function validasiPengaturan(input: unknown): Galat | { pengaturan: PengaturanBadge } {
  const obj = (input ?? {}) as {
    maks?: Record<string, unknown>;
    tingkat?: unknown;
    batas?: Record<string, unknown>;
    bobot?: Record<string, unknown>;
    bobotOrganisasi?: unknown;
  };

  const maks = {} as PengaturanBadge["maks"];
  for (const k of KOMPONEN) {
    const label = KOMPONEN_LABEL[k];
    const v = parseAngka(obj.maks?.[k]);
    if (v === null || Number.isNaN(v)) return { error: `Nilai maksimum ${label} wajib diisi angka.` };
    if (v <= 0) return { error: `Nilai maksimum ${label} harus lebih dari 0.` };
    if (v > 100000) return { error: `Nilai maksimum ${label} terlalu besar.` };
    if (!maks2Desimal(v)) return { error: `Nilai maksimum ${label} maksimal 2 angka di belakang koma.` };
    maks[k] = v;
  }

  if (!Array.isArray(obj.tingkat) || obj.tingkat.length === 0) return { error: "Minimal harus ada 1 badge." };
  if (obj.tingkat.length > MAKS_TINGKAT) return { error: `Maksimal ${MAKS_TINGKAT} badge.` };
  const tingkat: TingkatBadge[] = [];
  const namaDipakai = new Set<string>();
  for (const raw of obj.tingkat as { nama?: unknown; warna?: unknown }[]) {
    const nama = String(raw?.nama ?? "").trim().replace(/\s+/g, " ");
    if (!nama) return { error: "Nama badge wajib diisi." };
    if (nama.length > PANJANG_NAMA_BADGE) return { error: `Nama badge maksimal ${PANJANG_NAMA_BADGE} karakter.` };
    if (namaDipakai.has(nama.toLowerCase())) return { error: `Nama badge "${nama}" dipakai lebih dari sekali.` };
    namaDipakai.add(nama.toLowerCase());
    if (!isWarnaKey(raw?.warna)) return { error: `Pilih warna untuk badge "${nama}".` };
    tingkat.push({ nama, warna: raw.warna });
  }

  const batas = {} as PengaturanBadge["batas"];
  for (const g of KELOMPOK) {
    const list = obj.batas?.[g];
    if (!Array.isArray(list) || list.length !== tingkat.length) return { error: `Skor minimal badge untuk pangkat ${g} belum lengkap.` };
    const hasil: number[] = [];
    for (let i = 0; i < tingkat.length; i++) {
      const v = parseAngka(list[i]);
      const label = `Skor minimal ${tingkat[i].nama} untuk ${g}`;
      if (v === null || Number.isNaN(v)) return { error: `${label} wajib diisi angka.` };
      if (v < 0) return { error: `${label} tidak boleh kurang dari 0.` };
      if (v > SKOR_MAKS) return { error: `${label} terlalu besar.` };
      if (!maks2Desimal(v)) return { error: `${label} maksimal 2 angka di belakang koma.` };
      if (i > 0 && v >= hasil[i - 1]) {
        return { error: `${label} harus lebih kecil dari ${tingkat[i - 1].nama} (${formatAngka(hasil[i - 1])}).` };
      }
      hasil.push(v);
    }
    if (hasil[hasil.length - 1] !== 0) {
      return { error: `Badge terendah (${tingkat[tingkat.length - 1].nama}) untuk ${g} harus mulai dari skor 0, supaya setiap skor mendapat badge.` };
    }
    batas[g] = hasil;
  }

  const bobot = {} as PengaturanBadge["bobot"];
  for (const g of KELOMPOK) {
    const r = cekBobot(obj.bobot?.[g], `${g}, Semua Organisasi`);
    if ("error" in r) return r;
    bobot[g] = r.bobot;
  }

  const bobotOrganisasi: BobotOrganisasi[] = [];
  const orgDipakai = new Set<string>();
  for (const raw of Array.isArray(obj.bobotOrganisasi) ? (obj.bobotOrganisasi as { organisasi?: unknown; bobot?: Record<string, unknown> }[]) : []) {
    const organisasi = String(raw?.organisasi ?? "").trim();
    if (!organisasi) return { error: "Nama organisasi pada bobot khusus kosong." };
    if (organisasi.length > PANJANG_ORGANISASI) return { error: `Nama organisasi "${organisasi}" terlalu panjang.` };
    if (orgDipakai.has(organisasi.toLowerCase())) return { error: `Organisasi "${organisasi}" muncul lebih dari sekali.` };
    orgDipakai.add(organisasi.toLowerCase());
    const sel: BobotOrganisasi["bobot"] = {};
    for (const pk of PANGKAT_LIST) {
      if (!raw.bobot?.[pk]) continue;
      const r = cekBobot(raw.bobot[pk], `${pk}, ${organisasi}`);
      if ("error" in r) return r;
      sel[pk] = r.bobot;
    }
    if (Object.keys(sel).length > 0) bobotOrganisasi.push({ organisasi, bobot: sel });
  }
  bobotOrganisasi.sort((a, b) => a.organisasi.localeCompare(b.organisasi, "id"));

  return { pengaturan: { maks, tingkat, batas, bobot, bobotOrganisasi } };
}

/**
 * Format lama (sebelum bobot per Organisasi × Pangkat): { komponen: {k: {maks, bobot}}, tingkat: [{nama, warna, batas}] }.
 * Diubah ke format baru dengan bobot & batas yang sama untuk semua pangkat.
 */
export function dariFormatLama(input: unknown): unknown {
  const obj = (input ?? {}) as { komponen?: Record<string, { maks?: unknown; bobot?: unknown }>; tingkat?: unknown; maks?: unknown };
  if (obj.maks !== undefined || !obj.komponen) return input;
  const tingkat = (Array.isArray(obj.tingkat) ? (obj.tingkat as { nama?: unknown; warna?: unknown; batas?: unknown }[]) : [])
    .map((t) => ({ nama: t.nama, warna: t.warna, batas: Number(t.batas) }))
    .sort((a, b) => b.batas - a.batas);
  const bobot = Object.fromEntries(KOMPONEN.map((k) => [k, obj.komponen?.[k]?.bobot]));
  return {
    maks: Object.fromEntries(KOMPONEN.map((k) => [k, obj.komponen?.[k]?.maks])),
    tingkat: tingkat.map(({ nama, warna }) => ({ nama, warna })),
    batas: Object.fromEntries(KELOMPOK.map((g) => [g, tingkat.map((t) => t.batas)])),
    bobot: Object.fromEntries(KELOMPOK.map((g) => [g, bobot])),
    bobotOrganisasi: [],
  };
}

/** Sama persis (dipakai untuk tahu apakah pengaturan bulan ini berbeda dengan pengaturan saat ini). */
export function pengaturanSama(a: PengaturanBadge, b: PengaturanBadge) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- Periode "YYYY-MM" ----

export const POLA_PERIODE = /^\d{4}-(0[1-9]|1[0-2])$/;

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function isPeriode(value: unknown): value is string {
  return typeof value === "string" && POLA_PERIODE.test(value);
}

export function labelPeriode(periode: string) {
  const [tahun, bulan] = periode.split("-");
  const nama = NAMA_BULAN[Number(bulan) - 1];
  return nama ? `${nama} ${tahun}` : periode;
}

export function geserPeriode(periode: string, bulan: number) {
  const [y, m] = periode.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + bulan, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
