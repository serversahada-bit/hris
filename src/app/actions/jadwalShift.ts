"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import db from "@/lib/db";
import { getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import {
  DAFTAR_WARNA,
  cekPasanganJam,
  hariDariYmd,
  isYmd,
  keDetik,
  normalJam,
  rentangTanggal,
  seninDari,
  tambahHari,
  type ShiftMaster,
} from "@/lib/jadwalShift";
import {
  aturShiftUtama,
  ensureJadwalShiftTables,
  getJadwalRentang,
  getMasterShift,
  getPolaShift,
  kunciJadwal,
  terapkanPerubahanJadwal,
  type HasilTerapkan,
  type PerubahanJadwal,
} from "@/lib/jadwalShiftDb";

type Hasil = { success?: boolean; error?: string; message?: string };

const MAX_SEL = 6000;
const MAX_HARI_SALIN = 93;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function refresh() {
  revalidatePath("/jadwal_shift");
  revalidatePath("/kehadiran");
  revalidatePath("/ranking");
}

async function pengguna() {
  const user = await getUserDenganAkses("jadwal_shift");
  return user ? { id: user.id, nama: user.nama } : null;
}

function gagal(error: unknown, pesan: string): Hasil {
  console.error(pesan, error);
  const msg = error instanceof Error && /tidak ditemukan/i.test(error.message) ? error.message : `${pesan} Coba lagi.`;
  return { error: msg };
}

/** Hanya karyawan yang ada; mengembalikan id yang tidak dikenal. */
async function karyawanTakDikenal(ids: number[]) {
  const unik = [...new Set(ids)];
  if (unik.length === 0) return [];
  const [rows] = await db.query("SELECT id FROM karyawan WHERE id IN (?)", [unik]);
  const ada = new Set((rows as { id: number }[]).map((r) => Number(r.id)));
  return unik.filter((id) => !ada.has(id));
}

const ringkasHasil = (h: HasilTerapkan, awalan: string) => {
  const bagian = [`${h.diubah} jadwal diubah`];
  if (h.sama > 0) bagian.push(`${h.sama} sudah sama`);
  if (h.dihitungUlang > 0) bagian.push(`${h.dihitungUlang} presensi dihitung ulang`);
  return `${awalan}: ${bagian.join(", ")}.`;
};

// ---- Kalender ----

export type SelInput = { karyawanId: number; tanggal: string };

function cekSel(sel: unknown): SelInput[] | string {
  if (!Array.isArray(sel) || sel.length === 0) return "Pilih minimal satu tanggal.";
  if (sel.length > MAX_SEL) return `Maksimal ${MAX_SEL} sel sekali simpan.`;
  const out: SelInput[] = [];
  for (const s of sel) {
    const karyawanId = Number(s?.karyawanId);
    if (!Number.isInteger(karyawanId) || karyawanId <= 0 || !isYmd(s?.tanggal)) return "Data sel tidak valid.";
    out.push({ karyawanId, tanggal: s.tanggal });
  }
  return out;
}

function cekAlasan(alasan: unknown): string | null {
  const a = String(alasan ?? "").trim();
  return a.length >= 3 ? a.slice(0, 255) : null;
}

export async function simpanSelKalender(input: {
  sel: SelInput[];
  shiftId: number | null;
  masuk?: string | null;
  pulang?: string | null;
  alasan: string;
}): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const sel = cekSel(input?.sel);
  if (typeof sel === "string") return { error: sel };
  const alasan = cekAlasan(input.alasan);
  if (!alasan) return { error: "Alasan perubahan wajib diisi (minimal 3 huruf)." };

  try {
    await ensureJadwalShiftTables();
    const master = await getMasterShift();
    const shiftId = input.shiftId == null ? null : Number(input.shiftId);
    const m = shiftId ? master.find((x) => x.id === shiftId) : undefined;
    if (shiftId && !m) return { error: "Shift tidak ditemukan. Muat ulang halaman." };

    let masuk: string | null = null;
    let pulang: string | null = null;
    if (!m?.libur) {
      masuk = normalJam(input.masuk) ?? m?.masuk ?? null;
      pulang = input.pulang === "" || input.pulang === null ? null : (normalJam(input.pulang) ?? m?.pulang ?? null);
      if (input.masuk && !normalJam(input.masuk)) return { error: "Format jam masuk tidak valid (HH:MM)." };
      if (input.pulang && !normalJam(input.pulang)) return { error: "Format jam pulang tidak valid (HH:MM)." };
      const salah = cekPasanganJam(masuk, pulang);
      if (salah) return { error: salah };
    }
    if ((await karyawanTakDikenal(sel.map((s) => s.karyawanId))).length) return { error: "Ada karyawan yang tidak ditemukan." };

    const perubahan: PerubahanJadwal[] = sel.map((s) => ({ ...s, shiftId, masuk, pulang }));
    const hasil = await terapkanPerubahanJadwal(perubahan, {
      sumber: sel.length > 1 ? "massal" : "manual",
      alasan,
      user,
      simpan: true,
    });
    refresh();
    return { success: true, message: ringkasHasil(hasil, "Jadwal disimpan") };
  } catch (error) {
    return gagal(error, "Gagal menyimpan jadwal.");
  }
}

export async function kembalikanSelKalender(input: { sel: SelInput[]; alasan: string }): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const sel = cekSel(input?.sel);
  if (typeof sel === "string") return { error: sel };
  const alasan = cekAlasan(input.alasan);
  if (!alasan) return { error: "Alasan perubahan wajib diisi (minimal 3 huruf)." };
  try {
    const hasil = await terapkanPerubahanJadwal(
      sel.map((s) => ({ ...s, hapus: true })),
      { sumber: "kembali", alasan, user, simpan: true }
    );
    refresh();
    return { success: true, message: ringkasHasil(hasil, "Dikembalikan ke Shift Utama") };
  } catch (error) {
    return gagal(error, "Gagal mengembalikan jadwal.");
  }
}

// ---- Salin pola ----

export type InputSalinPola = {
  /** Tanggal mana saja di minggu sumber (dipakai Senin–Minggu minggu itu). */
  sumber: string;
  mulai: string;
  sampai: string;
  karyawanIds: number[];
  mode: "lewati" | "timpa";
  simpan: boolean;
};

export type HasilSalinPola = Hasil & {
  diubah?: number;
  sama?: number;
  dilewati?: number;
  dihitungUlang?: number;
  contoh?: { nama: string; tanggal: string; sebelum: string; sesudah: string; adaAbsen: boolean }[];
};

export async function salinPolaMingguan(input: InputSalinPola): Promise<HasilSalinPola> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  if (!isYmd(input?.sumber) || !isYmd(input.mulai) || !isYmd(input.sampai)) return { error: "Tanggal tidak valid." };
  if (input.mulai > input.sampai) return { error: "Tanggal mulai harus sebelum tanggal sampai." };
  const tanggal = rentangTanggal(input.mulai, input.sampai, MAX_HARI_SALIN + 1);
  if (tanggal.length > MAX_HARI_SALIN) return { error: `Rentang tujuan maksimal ${MAX_HARI_SALIN} hari.` };
  const ids = [...new Set((input.karyawanIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) return { error: "Pilih minimal satu karyawan." };
  if (ids.length * tanggal.length > MAX_SEL * 2) return { error: "Terlalu banyak data sekaligus. Kecilkan rentang atau jumlah karyawan." };

  try {
    if ((await karyawanTakDikenal(ids)).length) return { error: "Ada karyawan yang tidak ditemukan." };
    const senin = seninDari(input.sumber);
    const sumber = await getJadwalRentang(ids, senin, tambahHari(senin, 6));
    const tujuan = await getJadwalRentang(ids, input.mulai, input.sampai);

    const perubahan: PerubahanJadwal[] = [];
    let dilewati = 0;
    for (const id of ids) {
      for (const t of tanggal) {
        if (input.mode !== "timpa" && tujuan.get(kunciJadwal(id, t))?.sumber === "tanggal") {
          dilewati++;
          continue;
        }
        const offset = (hariDariYmd(t) + 6) % 7; // Senin = 0
        const src = sumber.get(kunciJadwal(id, tambahHari(senin, offset)));
        if (!src) continue;
        perubahan.push({ karyawanId: id, tanggal: t, shiftId: src.shiftId, masuk: src.masuk, pulang: src.pulang });
      }
    }

    const hasil = await terapkanPerubahanJadwal(perubahan, {
      sumber: "salin",
      alasan: `Salin pola minggu ${senin} s.d. ${tambahHari(senin, 6)}`,
      user,
      simpan: Boolean(input.simpan),
    });
    if (input.simpan) refresh();

    const [kRows] = await db.query("SELECT id, nama FROM karyawan WHERE id IN (?)", [ids]);
    const nama = new Map((kRows as { id: number; nama: string }[]).map((k) => [Number(k.id), String(k.nama ?? "")]));
    return {
      success: true,
      message: input.simpan ? ringkasHasil(hasil, "Pola disalin") : undefined,
      diubah: hasil.diubah,
      sama: hasil.sama,
      dilewati,
      dihitungUlang: hasil.dihitungUlang,
      contoh: hasil.rincian.slice(0, 300).map((r) => ({ ...r, nama: nama.get(r.karyawanId) ?? "-" })),
    };
  } catch (error) {
    return gagal(error, "Gagal menyalin pola.");
  }
}

// ---- Import Excel ----

export type PerubahanImport = { karyawanId: number; tanggal: string; shiftId: number | null; masuk: string | null; pulang: string | null };

export type BarisImportJadwal = {
  baris: number;
  nama: string;
  tanggal: string;
  isi: string;
  sebelum: string;
  sesudah: string;
  adaAbsen: boolean;
  error: string | null;
};

export type HasilPratinjauImportJadwal = Hasil & {
  perubahan?: PerubahanImport[];
  baris?: BarisImportJadwal[];
  sama?: number;
  dihitungUlang?: number;
};

function selKeTeks(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("result" in value) return String(value.result ?? "").trim();
    if ("text" in value) return String(value.text ?? "").trim();
    if ("richText" in value) return value.richText.map((r) => r.text).join("").trim();
  }
  return String(value).trim();
}

function tanggalHeader(value: ExcelJS.CellValue): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const m = selKeTeks(value).match(/(\d{4}-\d{2}-\d{2})/);
  return m && isYmd(m[1]) ? m[1] : null;
}

const RE_JAM = String.raw`(\d{1,2}[:.]\d{2})`;
const RE_RENTANG = new RegExp(`^${RE_JAM}(?:\\s*[-–]\\s*${RE_JAM})?$`);
const RE_KODE_RENTANG = new RegExp(`^([A-Za-z0-9]{1,10})\\s+${RE_JAM}(?:\\s*[-–]\\s*${RE_JAM})?$`);

/** Isi sel: kode shift ("R", "L"), jam ("10:00-18:00", atau jam masuk saja), atau kode + jam ("R 10:00-18:15"). */
function parseIsiSel(teks: string, master: ShiftMaster[]): Omit<PerubahanImport, "karyawanId" | "tanggal"> | string {
  // Kode shift nonaktif tetap dikenali supaya isi template yang tidak diubah tidak dianggap salah.
  const byKode = new Map(master.map((m) => [m.kode.toUpperCase(), m]));
  const kode = byKode.get(teks.toUpperCase());
  if (kode) return { shiftId: kode.id, masuk: kode.libur ? null : kode.masuk, pulang: kode.libur ? null : kode.pulang };

  let dasar: ShiftMaster | undefined;
  let jamMasuk: string;
  let jamPulang: string | undefined;
  const kr = teks.match(RE_KODE_RENTANG);
  const r = teks.match(RE_RENTANG);
  if (kr) {
    dasar = byKode.get(kr[1].toUpperCase());
    if (!dasar) return `Kode shift "${kr[1]}" tidak dikenal.`;
    if (dasar.libur) return "Shift Libur tidak punya jam.";
    [jamMasuk, jamPulang] = [kr[2], kr[3]];
  } else if (r) {
    [jamMasuk, jamPulang] = [r[1], r[2]];
  } else {
    return `Isi "${teks}" tidak dikenali. Pakai kode shift (lihat sheet Daftar Shift) atau jam seperti 10:00-18:00.`;
  }
  const masuk = normalJam(jamMasuk);
  const pulang = jamPulang ? normalJam(jamPulang) : null;
  if (!masuk || (jamPulang && !pulang)) return `Jam "${teks}" tidak valid.`;
  const salah = cekPasanganJam(masuk, pulang);
  if (salah) return salah;
  // Jam saja: pakai shift yang jamnya sama persis kalau ada, supaya tidak tercatat sebagai Jam Khusus.
  dasar ??= master.find((m) => m.aktif && !m.libur && keDetik(m.masuk) === keDetik(masuk) && keDetik(m.pulang) === keDetik(pulang));
  return { shiftId: dasar?.id ?? null, masuk, pulang };
}

export async function pratinjauImportJadwal(formData: FormData): Promise<HasilPratinjauImportJadwal> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file Excel (.xlsx) untuk diimpor." };
  if (file.size > MAX_IMPORT_BYTES) return { error: "Ukuran file maksimal 5MB." };
  if (!/\.xlsx$/i.test(file.name || "")) return { error: "Format file harus .xlsx (gunakan template yang disediakan)." };

  try {
    await ensureJadwalShiftTables();
    const wb = new ExcelJS.Workbook();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as any);
    const ws = wb.worksheets[0];
    if (!ws) return { error: "Sheet data tidak ditemukan di file Excel." };

    let kolomIdSistem = 0;
    let kolomIdKaryawan = 0;
    let kolomNama = 0;
    const kolomTanggal: { col: number; tanggal: string }[] = [];
    ws.getRow(1).eachCell((cell, col) => {
      const h = selKeTeks(cell.value).toLowerCase().replace(/[^a-z]/g, "");
      const tgl = tanggalHeader(cell.value);
      if (tgl) kolomTanggal.push({ col, tanggal: tgl });
      else if (h === "idsistem") kolomIdSistem = col;
      else if (h === "idkaryawan" || h === "nik") kolomIdKaryawan = col;
      else if (h === "nama" || h === "namakaryawan") kolomNama = col;
    });
    if (!kolomIdSistem && !kolomIdKaryawan) return { error: 'Kolom "ID Sistem" atau "ID Karyawan" tidak ditemukan. Gunakan template dari tombol Download Template.' };
    if (kolomTanggal.length === 0) return { error: "Kolom tanggal (YYYY-MM-DD) tidak ditemukan di baris judul. Gunakan template dari tombol Download Template." };
    if (kolomTanggal.length > MAX_HARI_SALIN) return { error: `Maksimal ${MAX_HARI_SALIN} kolom tanggal sekali import.` };

    const master = await getMasterShift();
    const [kRows] = await db.query("SELECT id, nama, id_karyawan FROM karyawan");
    const karyawan = kRows as { id: number; nama: string | null; id_karyawan: string | null }[];
    const byId = new Map(karyawan.map((k) => [Number(k.id), k]));
    const byIdKaryawan = new Map<string, typeof karyawan>();
    for (const k of karyawan) {
      const key = String(k.id_karyawan ?? "").trim().toLowerCase();
      if (key) byIdKaryawan.set(key, [...(byIdKaryawan.get(key) ?? []), k]);
    }

    const baris: BarisImportJadwal[] = [];
    const perubahan: PerubahanImport[] = [];
    const namaKaryawan = new Map<number, string>();
    const barisSel = new Map<string, { baris: number; isi: string }>();
    const sudahBaris = new Map<number, number>();

    for (let n = 2; n <= ws.rowCount; n++) {
      const row = ws.getRow(n);
      const teks = (col: number) => (col ? selKeTeks(row.getCell(col).value) : "");
      const idSistem = teks(kolomIdSistem);
      const idKaryawan = teks(kolomIdKaryawan);
      const namaFile = teks(kolomNama);
      const isiTanggal = kolomTanggal.map((k) => ({ ...k, isi: teks(k.col) })).filter((k) => k.isi && k.isi !== "-");
      if (!idSistem && !idKaryawan && isiTanggal.length === 0) continue;

      const errorBaris = (error: string) => baris.push({ baris: n, nama: namaFile || idKaryawan || "-", tanggal: "", isi: "", sebelum: "", sesudah: "", adaAbsen: false, error });
      let k: (typeof karyawan)[number] | undefined;
      if (idSistem) {
        k = byId.get(Number(idSistem));
        if (!k) {
          errorBaris(`ID Sistem ${idSistem} tidak ditemukan.`);
          continue;
        }
      } else {
        const cocok = byIdKaryawan.get(idKaryawan.toLowerCase()) ?? [];
        if (cocok.length !== 1) {
          errorBaris(cocok.length ? `ID Karyawan ${idKaryawan} dipakai lebih dari satu karyawan; isi ID Sistem.` : `ID Karyawan ${idKaryawan} tidak ditemukan.`);
          continue;
        }
        k = cocok[0];
      }
      const id = Number(k.id);
      if (sudahBaris.has(id)) {
        errorBaris(`Karyawan ini sudah ada di baris ${sudahBaris.get(id)}.`);
        continue;
      }
      sudahBaris.set(id, n);
      namaKaryawan.set(id, String(k.nama ?? ""));

      for (const sel of isiTanggal) {
        const hasil = parseIsiSel(sel.isi, master);
        if (typeof hasil === "string") {
          baris.push({ baris: n, nama: String(k.nama ?? ""), tanggal: sel.tanggal, isi: sel.isi, sebelum: "", sesudah: "", adaAbsen: false, error: hasil });
          continue;
        }
        perubahan.push({ karyawanId: id, tanggal: sel.tanggal, ...hasil });
        barisSel.set(kunciJadwal(id, sel.tanggal), { baris: n, isi: sel.isi });
      }
    }

    // Hanya sel yang hasilnya berbeda dari jadwal sekarang yang akan disimpan.
    const hasil = await terapkanPerubahanJadwal(perubahan, { sumber: "import", alasan: "Import Excel", user, simpan: false });
    const berubah = new Set(hasil.rincian.map((r) => kunciJadwal(r.karyawanId, r.tanggal)));
    for (const r of hasil.rincian) {
      const asal = barisSel.get(kunciJadwal(r.karyawanId, r.tanggal));
      baris.push({
        baris: asal?.baris ?? 0,
        nama: namaKaryawan.get(r.karyawanId) ?? "-",
        tanggal: r.tanggal,
        isi: asal?.isi ?? "",
        sebelum: r.sebelum,
        sesudah: r.sesudah,
        adaAbsen: r.adaAbsen,
        error: null,
      });
    }
    baris.sort((a, b) => Number(!a.error) - Number(!b.error) || a.baris - b.baris || a.tanggal.localeCompare(b.tanggal));
    return {
      success: true,
      perubahan: perubahan.filter((p) => berubah.has(kunciJadwal(p.karyawanId, p.tanggal))),
      baris,
      sama: hasil.sama,
      dihitungUlang: hasil.dihitungUlang,
    };
  } catch (error) {
    return gagal(error, "File tidak bisa dibaca.");
  }
}

export async function simpanImportJadwal(input: { perubahan: PerubahanImport[] }): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const list = Array.isArray(input?.perubahan) ? input.perubahan : [];
  if (list.length === 0) return { error: "Tidak ada perubahan untuk disimpan." };
  if (list.length > MAX_SEL * 2) return { error: "Terlalu banyak perubahan sekaligus. Pecah file per bagian." };

  const perubahan: PerubahanJadwal[] = [];
  for (const p of list) {
    const karyawanId = Number(p?.karyawanId);
    if (!Number.isInteger(karyawanId) || karyawanId <= 0 || !isYmd(p?.tanggal)) return { error: "Data import tidak valid. Baca ulang file." };
    const shiftId = p.shiftId == null ? null : Number(p.shiftId);
    const masuk = p.masuk ? normalJam(p.masuk) : null;
    const pulang = p.pulang ? normalJam(p.pulang) : null;
    perubahan.push({ karyawanId, tanggal: p.tanggal, shiftId, masuk, pulang });
  }
  try {
    await ensureJadwalShiftTables();
    const master = await getMasterShift();
    for (const p of perubahan) {
      const m = p.shiftId ? master.find((x) => x.id === p.shiftId) : undefined;
      if (p.shiftId && !m) return { error: "Ada shift yang sudah tidak ada. Baca ulang file." };
      if (!m?.libur) {
        const salah = cekPasanganJam(p.masuk ?? m?.masuk ?? null, p.pulang ?? null);
        if (salah) return { error: salah };
      }
    }
    if ((await karyawanTakDikenal(perubahan.map((p) => p.karyawanId))).length) return { error: "Ada karyawan yang tidak ditemukan." };
    const hasil = await terapkanPerubahanJadwal(perubahan, { sumber: "import", alasan: "Import Excel", user, simpan: true });
    refresh();
    return { success: true, message: ringkasHasil(hasil, "Import disimpan") };
  } catch (error) {
    return gagal(error, "Gagal menyimpan import.");
  }
}

// ---- Daftar Shift ----

export async function simpanShift(input: {
  id?: number | null;
  kode: string;
  nama: string;
  masuk: string;
  pulang: string;
  warna: string;
  urutan?: number;
}): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const kode = String(input?.kode ?? "").trim().toUpperCase();
  const nama = String(input?.nama ?? "").trim();
  if (!/^[A-Z0-9]{1,6}$/.test(kode)) return { error: "Kode shift 1-6 huruf/angka tanpa spasi, mis. P, S1, MLM." };
  if (kode === "JK") return { error: 'Kode "JK" dipakai sistem untuk Jam Khusus. Pilih kode lain.' };
  if (!nama || nama.length > 60) return { error: "Nama shift wajib diisi (maksimal 60 huruf)." };
  const warna = DAFTAR_WARNA.includes(input.warna as never) ? input.warna : "ungu";
  const urutan = Number.isFinite(Number(input.urutan)) ? Math.trunc(Number(input.urutan)) : 50;

  try {
    await ensureJadwalShiftTables();
    const master = await getMasterShift();
    const lama = input.id ? master.find((m) => m.id === Number(input.id)) : undefined;
    if (input.id && !lama) return { error: "Shift tidak ditemukan. Muat ulang halaman." };
    if (master.some((m) => m.kode.toUpperCase() === kode && m.id !== lama?.id)) return { error: `Kode ${kode} sudah dipakai shift lain.` };

    let masuk: string | null = null;
    let pulang: string | null = null;
    if (!lama?.libur) {
      masuk = normalJam(input.masuk);
      pulang = input.pulang ? normalJam(input.pulang) : null;
      if (!masuk) return { error: "Jam masuk wajib diisi (HH:MM)." };
      if (input.pulang && !pulang) return { error: "Format jam pulang tidak valid (HH:MM)." };
      const salah = cekPasanganJam(masuk, pulang);
      if (salah) return { error: salah };
    }

    if (lama) {
      await db.query("UPDATE shift_master SET kode = ?, nama = ?, jam_masuk = ?, jam_pulang = ?, warna = ?, urutan = ?, updated_by = ? WHERE id = ?", [
        kode,
        nama,
        masuk,
        pulang,
        warna,
        urutan,
        user.id,
        lama.id,
      ]);
    } else {
      await db.query("INSERT INTO shift_master (kode, nama, jam_masuk, jam_pulang, is_libur, warna, urutan, updated_by) VALUES (?, ?, ?, ?, 0, ?, ?, ?)", [
        kode,
        nama,
        masuk,
        pulang,
        warna,
        urutan,
        user.id,
      ]);
    }
    refresh();
    return { success: true, message: lama ? `Shift ${kode} diperbarui.` : `Shift ${kode} ditambahkan.` };
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") return { error: `Kode ${kode} sudah dipakai shift lain.` };
    return gagal(error, "Gagal menyimpan shift.");
  }
}

export async function ubahAktifShift(id: number, aktif: boolean): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  try {
    await ensureJadwalShiftTables();
    const master = await getMasterShift();
    const m = master.find((x) => x.id === Number(id));
    if (!m) return { error: "Shift tidak ditemukan." };
    if (m.libur && !aktif) return { error: "Shift Libur tidak bisa dinonaktifkan." };
    if (!aktif) {
      const pola = await getPolaShift();
      const dipakai = pola.filter((p) => Object.values(p.hari).includes(m.id));
      if (dipakai.length) return { error: `Shift ${m.kode} masih dipakai di Shift Utama: ${dipakai.map((p) => p.nama).join(", ")}. Ganti dulu di sana.` };
    }
    await db.query("UPDATE shift_master SET is_aktif = ?, updated_by = ? WHERE id = ?", [aktif ? 1 : 0, user.id, m.id]);
    refresh();
    return { success: true, message: `Shift ${m.kode} ${aktif ? "diaktifkan" : "dinonaktifkan"}.` };
  } catch (error) {
    return gagal(error, "Gagal mengubah status shift.");
  }
}

// ---- Shift Utama (pola mingguan) ----

export async function simpanPolaShift(input: { id?: number | null; nama: string; keterangan: string; hari: Record<number, number> }): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const nama = String(input?.nama ?? "").trim();
  if (!nama || nama.length > 80) return { error: "Nama Shift Utama wajib diisi (maksimal 80 huruf)." };
  const keterangan = String(input.keterangan ?? "").trim().slice(0, 255);

  try {
    await ensureJadwalShiftTables();
    const master = await getMasterShift();
    const idMaster = new Set(master.map((m) => m.id));
    const hari: [number, number][] = [];
    for (let h = 0; h <= 6; h++) {
      const shiftId = Number(input.hari?.[h]);
      if (!idMaster.has(shiftId)) return { error: "Setiap hari (Senin s/d Minggu) wajib diisi shift." };
      hari.push([h, shiftId]);
    }
    const pola = await getPolaShift();
    const lama = input.id ? pola.find((p) => p.id === Number(input.id)) : undefined;
    if (input.id && !lama) return { error: "Shift Utama tidak ditemukan. Muat ulang halaman." };
    if (pola.some((p) => p.nama.toLowerCase() === nama.toLowerCase() && p.id !== lama?.id)) return { error: `Nama "${nama}" sudah dipakai.` };

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      let polaId = lama?.id ?? 0;
      if (lama) {
        await conn.query("UPDATE shift_pola SET nama = ?, keterangan = ?, updated_by = ? WHERE id = ?", [nama, keterangan || null, user.id, lama.id]);
        await conn.query("DELETE FROM shift_pola_hari WHERE pola_id = ?", [lama.id]);
      } else {
        const [res] = await conn.query("INSERT INTO shift_pola (nama, keterangan, updated_by) VALUES (?, ?, ?)", [nama, keterangan || null, user.id]);
        polaId = Number((res as { insertId: number }).insertId);
      }
      await conn.query("INSERT INTO shift_pola_hari (pola_id, hari, shift_id) VALUES ?", [hari.map(([h, s]) => [polaId, h, s])]);
      await conn.commit();
    } catch (error) {
      await conn.rollback().catch(() => {});
      throw error;
    } finally {
      conn.release();
    }
    refresh();
    return { success: true, message: lama ? `Shift Utama "${nama}" diperbarui.` : `Shift Utama "${nama}" ditambahkan.` };
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") return { error: `Nama "${nama}" sudah dipakai.` };
    return gagal(error, "Gagal menyimpan Shift Utama.");
  }
}

export async function hapusPolaShift(id: number): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  try {
    await ensureJadwalShiftTables();
    const pola = (await getPolaShift()).find((p) => p.id === Number(id));
    if (!pola) return { error: "Shift Utama tidak ditemukan." };
    if (pola.isDefault) return { error: "Shift Utama default tidak bisa dihapus. Jadikan pola lain default dulu." };
    const [rows] = await db.query("SELECT COUNT(*) AS c FROM shift_karyawan WHERE pola_id = ?", [pola.id]);
    const dipakai = Number((rows as { c: number }[])[0]?.c) || 0;
    if (dipakai > 0) return { error: `Masih dipakai ${dipakai} karyawan (termasuk yang non-aktif). Pindahkan dulu ke Shift Utama lain.` };
    await db.query("DELETE FROM shift_pola_hari WHERE pola_id = ?", [pola.id]);
    await db.query("DELETE FROM shift_pola WHERE id = ?", [pola.id]);
    refresh();
    return { success: true, message: `Shift Utama "${pola.nama}" dihapus.` };
  } catch (error) {
    return gagal(error, "Gagal menghapus Shift Utama.");
  }
}

export async function jadikanPolaDefault(id: number): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  try {
    await ensureJadwalShiftTables();
    const pola = (await getPolaShift()).find((p) => p.id === Number(id));
    if (!pola) return { error: "Shift Utama tidak ditemukan." };
    await db.query("UPDATE shift_pola SET is_default = IF(id = ?, 1, 0), updated_by = IF(id = ?, ?, updated_by)", [pola.id, pola.id, user.id]);
    refresh();
    return { success: true, message: `"${pola.nama}" sekarang jadi Shift Utama default.` };
  } catch (error) {
    return gagal(error, "Gagal mengubah default.");
  }
}

export async function aturShiftUtamaKaryawan(input: { karyawanIds: number[]; polaId: number | null }): Promise<Hasil> {
  const user = await pengguna();
  if (!user) return { error: PESAN_TANPA_AKSES };
  const ids = [...new Set((input?.karyawanIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) return { error: "Pilih minimal satu karyawan." };
  const polaId = input.polaId == null ? null : Number(input.polaId);
  try {
    if ((await karyawanTakDikenal(ids)).length) return { error: "Ada karyawan yang tidak ditemukan." };
    const n = await aturShiftUtama(ids, polaId, user);
    refresh();
    return { success: true, message: n ? `Shift Utama ${n} karyawan diperbarui.` : "Tidak ada yang berubah." };
  } catch (error) {
    return gagal(error, "Gagal mengatur Shift Utama.");
  }
}
