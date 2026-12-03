import { requireMenu } from "@/lib/auth";
import db from "@/lib/db";
import { JENIS_MASTER, ensureMasterDataTables, type JenisMaster } from "@/lib/masterData";
import { PANGKAT_LIST, normalisasiPangkat } from "@/lib/pangkat";
import MasterDataClient from "./MasterDataClient";

export const metadata = {
  title: "Master Data - Great HRIS",
  description: "Daftar pilihan Organisasi, Posisi, dan Pangkat untuk data karyawan.",
};

export const revalidate = 0;

export type ItemMaster = { id: number; nama: string; jumlah: number };
export type NilaiLepas = { nama: string; jumlah: number };

export type DaftarMaster = {
  jenis: JenisMaster;
  items: ItemMaster[];
  /** Nilai di data karyawan aktif yang belum ada di daftar. */
  lepas: NilaiLepas[];
  kosong: number;
};

export type DaftarPangkat = {
  items: { nama: string; jumlah: number }[];
  lepas: NilaiLepas[];
  kosong: number;
};

const FILTER_AKTIF = "(status_karyawan IS NULL OR status_karyawan != 'Non-Aktif')";

async function hitungNilai(kolom: "organisasi" | "posisi" | "pangkat") {
  const [rows] = await db.query(
    `SELECT TRIM(\`${kolom}\`) AS nilai, COUNT(*) AS jumlah FROM karyawan WHERE ${FILTER_AKTIF} GROUP BY TRIM(\`${kolom}\`)`
  );
  return (rows as { nilai: string | null; jumlah: number }[]).map((r) => ({ nilai: r.nilai ?? "", jumlah: Number(r.jumlah) }));
}

async function susunDaftar(jenis: JenisMaster): Promise<DaftarMaster> {
  const [[rows], nilai] = await Promise.all([
    db.query("SELECT id, nama FROM master_data WHERE jenis = ? ORDER BY nama ASC", [jenis]),
    hitungNilai(jenis),
  ]);
  const terpakai = new Map<string, number>();
  let kosong = 0;
  const lepas: NilaiLepas[] = [];
  for (const n of nilai) {
    if (!n.nilai) kosong += n.jumlah;
    else terpakai.set(n.nilai.toLowerCase(), (terpakai.get(n.nilai.toLowerCase()) ?? 0) + n.jumlah);
  }
  const items = (rows as { id: number; nama: string }[]).map((r) => {
    const key = r.nama.toLowerCase();
    const jumlah = terpakai.get(key) ?? 0;
    terpakai.delete(key);
    return { id: r.id, nama: r.nama, jumlah };
  });
  for (const n of nilai) {
    if (n.nilai && terpakai.has(n.nilai.toLowerCase())) lepas.push({ nama: n.nilai, jumlah: n.jumlah });
  }
  lepas.sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama));
  return { jenis, items, lepas, kosong };
}

async function susunPangkat(): Promise<DaftarPangkat> {
  const nilai = await hitungNilai("pangkat");
  const jumlahPer = new Map<string, number>();
  let kosong = 0;
  const lepas: NilaiLepas[] = [];
  for (const n of nilai) {
    const p = normalisasiPangkat(n.nilai);
    if (!n.nilai) kosong += n.jumlah;
    else if (p) jumlahPer.set(p, (jumlahPer.get(p) ?? 0) + n.jumlah);
    else lepas.push({ nama: n.nilai, jumlah: n.jumlah });
  }
  lepas.sort((a, b) => b.jumlah - a.jumlah);
  return { items: PANGKAT_LIST.map((p) => ({ nama: p, jumlah: jumlahPer.get(p) ?? 0 })), lepas, kosong };
}

export default async function MasterDataPage() {
  await requireMenu("master_data");

  let daftar: DaftarMaster[] = [];
  let pangkat: DaftarPangkat = { items: PANGKAT_LIST.map((p) => ({ nama: p, jumlah: 0 })), lepas: [], kosong: 0 };
  try {
    await ensureMasterDataTables();
    [daftar, pangkat] = await Promise.all([Promise.all(JENIS_MASTER.map(susunDaftar)), susunPangkat()]);
  } catch (error) {
    console.error("Failed to fetch master data:", error);
  }

  return <MasterDataClient daftar={daftar} pangkat={pangkat} />;
}
