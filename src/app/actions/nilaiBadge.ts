"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import db from "@/lib/db";
import { getUserDenganAkses, PESAN_TANPA_AKSES } from "@/lib/auth";
import {
  KOMPONEN,
  KOMPONEN_LABEL,
  bulat4,
  cekNilai,
  hitungSkor,
  isKelompok,
  isPeriode,
  labelPeriode,
  parseAngka,
  skemaKaryawan,
  teksBobot,
  teksSumberBobot,
  tentukanTingkat,
  validasiPengaturan,
  type KomponenKey,
  type NilaiKomponen,
  type SkemaNilai,
} from "@/lib/badgeKpi";
import {
  ensureBadgeKpiTables,
  getPengaturanAktif,
  getPengaturanPeriode,
  kirimNotifBadge,
  periodeSekarang,
  pratinjauHitungUlang,
  simpanNilaiPeriode,
  simpanPengaturanAktif,
  terapkanHitungUlang,
  type GantiBadge,
  type PerubahanHitungUlang,
  type PerubahanNilai,
} from "@/lib/badgeKpiDb";

type Hasil = { success?: boolean; error?: string; message?: string };

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_BARIS = 2000;

function refresh() {
  revalidatePath("/nilai_badge");
  revalidatePath("/nilai_badge/pengaturan");
}

function cekPeriode(periode: unknown): string | null {
  if (!isPeriode(periode)) return "Bulan tidak valid.";
  if (periode > periodeSekarang()) return "Bulan yang belum berjalan belum bisa dinilai.";
  return null;
}

// ---- Simpan nilai (tabel massal & form per karyawan) ----

export type InputSimpanNilai = {
  periode: string;
  /** Nilai per komponen: angka / teks angka, null atau "" = dikosongkan, tidak ada = tidak diubah. */
  perubahan: { karyawanId: number; nilai: Partial<Record<KomponenKey, number | string | null>> }[];
  konfirmasi?: boolean;
};

export type HasilSimpanNilaiAksi = Hasil & { perluKonfirmasi?: GantiBadge[] };

export async function simpanNilaiBadge(input: InputSimpanNilai): Promise<HasilSimpanNilaiAksi> {
  const user = await getUserDenganAkses("nilai_badge");
  if (!user) return { error: PESAN_TANPA_AKSES };
  const salahPeriode = cekPeriode(input?.periode);
  if (salahPeriode) return { error: salahPeriode };
  if (!Array.isArray(input.perubahan) || input.perubahan.length === 0) return { error: "Tidak ada nilai yang diubah." };
  if (input.perubahan.length > MAX_BARIS) return { error: `Maksimal ${MAX_BARIS} karyawan sekali simpan.` };

  const perubahan: PerubahanNilai[] = [];
  for (const raw of input.perubahan) {
    const karyawanId = Number(raw?.karyawanId);
    if (!Number.isInteger(karyawanId) || karyawanId <= 0) return { error: "Data karyawan tidak valid." };
    const nilai: PerubahanNilai["nilai"] = {};
    for (const k of KOMPONEN) {
      if (!raw.nilai || !(k in raw.nilai)) continue;
      const v = parseAngka(raw.nilai[k]);
      if (v !== null && Number.isNaN(v)) return { error: `${KOMPONEN_LABEL[k]} harus berupa angka.` };
      nilai[k] = v;
    }
    perubahan.push({ karyawanId, nilai });
  }

  try {
    await ensureBadgeKpiTables();
    const hasil = await simpanNilaiPeriode(input.periode, perubahan, Boolean(input.konfirmasi), user.id);
    if ("error" in hasil) return { error: hasil.error };
    if ("perluKonfirmasi" in hasil) return { perluKonfirmasi: hasil.perluKonfirmasi };
    refresh();
    const rincian = [
      hasil.lengkap > 0 ? `${hasil.lengkap} badge dihitung` : "",
      hasil.belumLengkap > 0 ? `${hasil.belumLengkap} belum lengkap` : "",
    ].filter(Boolean);
    return {
      success: true,
      message: `Nilai ${hasil.disimpan} karyawan disimpan untuk ${labelPeriode(input.periode)}${rincian.length ? ` (${rincian.join(", ")})` : ""}.`,
    };
  } catch (error) {
    console.error("Gagal menyimpan nilai badge:", error);
    return { error: "Gagal menyimpan. Coba lagi." };
  }
}

// ---- Import Excel ----

export type BarisImport = {
  baris: number;
  karyawanId: number | null;
  nama: string;
  idKaryawan: string;
  /** Nilai dari file; tidak ada = sel kosong (nilai lama dipertahankan). */
  dariFile: Partial<Record<KomponenKey, number>>;
  lama: NilaiKomponen;
  hasil: NilaiKomponen;
  /** "Staff · Marketing · 40/40/20": bobot yang dipakai (sudah dikunci, atau yang akan dikunci saat disimpan). */
  bobot: string | null;
  skor: number | null;
  badge: string | null;
  warna: string | null;
  berubah: boolean;
  error: string | null;
};

export type HasilPratinjauImport = Hasil & { periode?: string; baris?: BarisImport[] };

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

function normalHeader(s: string) {
  return s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z]/g, "");
}

/** Baca file import tanpa menyimpan: hasilnya ditampilkan untuk dicek dulu, lalu disimpan lewat simpanNilaiBadge. */
export async function pratinjauImportNilai(formData: FormData): Promise<HasilPratinjauImport> {
  if (!(await getUserDenganAkses("nilai_badge"))) return { error: PESAN_TANPA_AKSES };
  const periode = String(formData.get("periode") ?? "");
  const salahPeriode = cekPeriode(periode);
  if (salahPeriode) return { error: salahPeriode };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file Excel (.xlsx) untuk diimpor." };
  if (file.size > MAX_IMPORT_BYTES) return { error: "Ukuran file maksimal 5MB." };
  if (!/\.xlsx$/i.test(file.name || "")) return { error: "Format file harus .xlsx (gunakan template yang disediakan)." };

  try {
    await ensureBadgeKpiTables();
    const wb = new ExcelJS.Workbook();
    // exceljs' bundled types predate Node's generic Buffer<TArrayBuffer>; runtime accepts a plain Buffer fine.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as any);
    const ws = wb.worksheets[0];
    if (!ws) return { error: "Sheet data tidak ditemukan di file Excel." };

    // Kolom dicari dari judul header: "ID Sistem", "ID Karyawan", "Nama", "Kinerja (maks 100)", dst.
    const kolom: Partial<Record<"idSistem" | "idKaryawan" | "nama" | KomponenKey, number>> = {};
    ws.getRow(1).eachCell((cell, col) => {
      const h = normalHeader(selKeTeks(cell.value));
      if (h === "idsistem") kolom.idSistem = col;
      else if (h === "idkaryawan" || h === "nik") kolom.idKaryawan = col;
      else if (h === "nama" || h === "namakaryawan") kolom.nama = col;
      else for (const k of KOMPONEN) if (h === k) kolom[k] = col;
    });
    if (!kolom.idSistem && !kolom.idKaryawan) {
      return { error: 'Kolom "ID Sistem" atau "ID Karyawan" tidak ditemukan. Gunakan template dari tombol Download Template.' };
    }
    if (!KOMPONEN.some((k) => kolom[k])) {
      return { error: "Kolom Kinerja / Marketing / Perilaku tidak ditemukan. Gunakan template dari tombol Download Template." };
    }
    if (ws.rowCount - 1 > MAX_BARIS) return { error: `Maksimal ${MAX_BARIS} baris sekali import.` };

    const p = (await getPengaturanPeriode(periode)) ?? (await getPengaturanAktif());
    const [kRows] = await db.query("SELECT id, nama, id_karyawan, pangkat, organisasi FROM karyawan");
    const karyawan = kRows as {
      id: number;
      nama: string | null;
      id_karyawan: string | null;
      pangkat: string | null;
      organisasi: string | null;
    }[];
    const byId = new Map(karyawan.map((k) => [Number(k.id), k]));
    const byIdKaryawan = new Map<string, typeof karyawan>();
    for (const k of karyawan) {
      const key = String(k.id_karyawan ?? "").trim().toLowerCase();
      if (!key) continue;
      byIdKaryawan.set(key, [...(byIdKaryawan.get(key) ?? []), k]);
    }
    const [nRows] = await db.query(
      `SELECT karyawan_id, kinerja, marketing, perilaku, kelompok, organisasi_bobot, bobot_kinerja, bobot_marketing, bobot_perilaku
       FROM kpi_nilai WHERE periode = ?`,
      [periode]
    );
    const nilaiLama = new Map(
      (nRows as Record<string, unknown>[]).map((r) => [
        Number(r.karyawan_id),
        Object.fromEntries(KOMPONEN.map((k) => [k, r[k] === null ? null : Number(r[k])])) as NilaiKomponen,
      ])
    );
    // Bobot yang sudah dikunci untuk karyawan ini di bulan ini (sama dengan skemaDariRow di lib/badgeKpiDb).
    const skemaLama = new Map<number, SkemaNilai>();
    for (const r of nRows as Record<string, unknown>[]) {
      if (!isKelompok(r.kelompok) || KOMPONEN.some((k) => r[`bobot_${k}`] === null)) continue;
      skemaLama.set(Number(r.karyawan_id), {
        kelompok: r.kelompok,
        organisasi: r.organisasi_bobot ? String(r.organisasi_bobot) : null,
        bobot: Object.fromEntries(KOMPONEN.map((k) => [k, Number(r[`bobot_${k}`])])) as SkemaNilai["bobot"],
      });
    }

    const hasil: BarisImport[] = [];
    const sudah = new Map<number, number>();
    for (let n = 2; n <= ws.rowCount; n++) {
      const row = ws.getRow(n);
      const teks = (col?: number) => (col ? selKeTeks(row.getCell(col).value) : "");
      const idSistem = teks(kolom.idSistem);
      const idKaryawan = teks(kolom.idKaryawan);
      const namaFile = teks(kolom.nama);
      const isiKomponen = KOMPONEN.map((k) => teks(kolom[k]));
      if (!idSistem && !idKaryawan && !namaFile && isiKomponen.every((v) => !v)) continue;

      const kosong: NilaiKomponen = { kinerja: null, marketing: null, perilaku: null };
      const item: BarisImport = {
        baris: n,
        karyawanId: null,
        nama: namaFile || "-",
        idKaryawan,
        dariFile: {},
        lama: kosong,
        hasil: kosong,
        bobot: null,
        skor: null,
        badge: null,
        warna: null,
        berubah: false,
        error: null,
      };
      hasil.push(item);

      // Cocokkan pakai ID Sistem dulu, lalu ID Karyawan. Nama hanya keterangan.
      let k: (typeof karyawan)[number] | undefined;
      if (idSistem) {
        k = /^\d+$/.test(idSistem) ? byId.get(Number(idSistem)) : undefined;
        if (!k) {
          item.error = `ID Sistem "${idSistem}" tidak ditemukan.`;
          continue;
        }
      } else {
        const cocok = byIdKaryawan.get(idKaryawan.toLowerCase()) ?? [];
        if (cocok.length === 0) {
          item.error = `ID Karyawan "${idKaryawan}" tidak ditemukan.`;
          continue;
        }
        if (cocok.length > 1) {
          item.error = `ID Karyawan "${idKaryawan}" dipakai ${cocok.length} karyawan. Isi kolom ID Sistem.`;
          continue;
        }
        k = cocok[0];
      }
      item.karyawanId = Number(k.id);
      item.nama = k.nama || namaFile || `#${k.id}`;
      item.idKaryawan = String(k.id_karyawan ?? "").trim();
      if (sudah.has(item.karyawanId)) {
        item.error = `Karyawan ini sudah ada di baris ${sudah.get(item.karyawanId)}.`;
        continue;
      }
      sudah.set(item.karyawanId, n);

      item.lama = nilaiLama.get(item.karyawanId) ?? kosong;
      const skema = skemaLama.get(item.karyawanId) ?? skemaKaryawan(p, k.pangkat, k.organisasi);
      item.bobot = `${teksSumberBobot(skema)} · ${teksBobot(skema.bobot)}`;
      const baru = { ...item.lama };
      const salah: string[] = [];
      KOMPONEN.forEach((kom, i) => {
        if (!isiKomponen[i]) return;
        // Angka dari Excel bisa membawa sisa pecahan rumus (95,60000000001): dirapikan ke 4 desimal.
        const mentah = parseAngka(isiKomponen[i]);
        const v = mentah === null || Number.isNaN(mentah) ? mentah : bulat4(mentah);
        const pesan = cekNilai(KOMPONEN_LABEL[kom], v);
        if (pesan) salah.push(pesan);
        else if (v !== null) {
          item.dariFile[kom] = v;
          baru[kom] = v;
        }
      });
      if (salah.length > 0) {
        item.error = salah.join(" ");
        continue;
      }
      item.hasil = baru;
      item.berubah = KOMPONEN.some((kom) => baru[kom] !== item.lama[kom]);
      item.skor = hitungSkor(baru, p.maks, skema.bobot);
      if (item.skor !== null) {
        const t = tentukanTingkat(item.skor, p, skema.kelompok);
        item.badge = t.nama;
        item.warna = t.warna;
      }
    }

    if (hasil.length === 0) return { error: "File tidak berisi data. Isi nilai mulai baris ke-2." };
    return { success: true, periode, baris: hasil };
  } catch (error) {
    console.error("Gagal membaca file import nilai badge:", error);
    return { error: "File tidak bisa dibaca. Pastikan formatnya .xlsx dari template." };
  }
}

// ---- Hitung ulang ----

export type HasilPratinjauHitungUlang = Hasil & { pengaturanSama?: boolean; dinilai?: number; perubahan?: PerubahanHitungUlang[] };

export async function pratinjauHitungUlangBadge(periode: string): Promise<HasilPratinjauHitungUlang> {
  if (!(await getUserDenganAkses("nilai_badge"))) return { error: PESAN_TANPA_AKSES };
  const salahPeriode = cekPeriode(periode);
  if (salahPeriode) return { error: salahPeriode };
  try {
    await ensureBadgeKpiTables();
    const hasil = await pratinjauHitungUlang(periode);
    if ("error" in hasil) return { error: hasil.error };
    return { success: true, ...hasil };
  } catch (error) {
    console.error("Gagal pratinjau hitung ulang badge:", error);
    return { error: "Gagal menghitung pratinjau. Coba lagi." };
  }
}

export async function hitungUlangBadge(periode: string): Promise<Hasil> {
  const user = await getUserDenganAkses("nilai_badge");
  if (!user) return { error: PESAN_TANPA_AKSES };
  const salahPeriode = cekPeriode(periode);
  if (salahPeriode) return { error: salahPeriode };
  try {
    await ensureBadgeKpiTables();
    const hasil = await terapkanHitungUlang(periode, user.id);
    if ("error" in hasil) return { error: hasil.error };
    refresh();
    return {
      success: true,
      message: `${labelPeriode(periode)} dihitung ulang dengan pengaturan saat ini serta pangkat & organisasi terbaru. ${hasil.berubah} dari ${hasil.dinilai} karyawan berubah bobot, skor, atau badgenya.`,
    };
  } catch (error) {
    console.error("Gagal hitung ulang badge:", error);
    return { error: "Gagal menghitung ulang. Coba lagi." };
  }
}

// ---- Notifikasi ----

export async function kirimNotifikasiBadge(periode: string): Promise<Hasil> {
  if (!(await getUserDenganAkses("nilai_badge"))) return { error: PESAN_TANPA_AKSES };
  const salahPeriode = cekPeriode(periode);
  if (salahPeriode) return { error: salahPeriode };
  try {
    await ensureBadgeKpiTables();
    const hasil = await kirimNotifBadge(periode);
    if ("error" in hasil) return { error: hasil.error };
    refresh();
    return {
      success: true,
      message: `Notifikasi badge ${labelPeriode(periode)} dikirim untuk ${hasil.karyawan} karyawan (${hasil.perangkat} perangkat). Karyawan yang belum mengaktifkan notifikasi di Great tidak menerimanya.`,
    };
  } catch (error) {
    console.error("Gagal mengirim notifikasi badge:", error);
    return { error: "Gagal mengirim notifikasi. Coba lagi." };
  }
}

// ---- Pengaturan ----

export async function simpanPengaturanBadge(input: unknown): Promise<Hasil> {
  const user = await getUserDenganAkses("pengaturan_badge");
  if (!user) return { error: PESAN_TANPA_AKSES };
  const hasil = validasiPengaturan(input);
  if ("error" in hasil) return { error: hasil.error };
  try {
    await ensureBadgeKpiTables();
    await simpanPengaturanAktif(hasil.pengaturan, user.id);
    refresh();
    return {
      success: true,
      message:
        "Pengaturan disimpan. Berlaku untuk bulan yang belum punya nilai; bulan yang sudah terkunci tetap memakai pengaturannya sendiri sampai dihitung ulang.",
    };
  } catch (error) {
    console.error("Gagal menyimpan pengaturan badge:", error);
    return { error: "Gagal menyimpan. Coba lagi." };
  }
}
