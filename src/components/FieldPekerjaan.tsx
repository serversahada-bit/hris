"use client";

import { useId, useState } from "react";
import { PANGKAT_LIST } from "@/lib/pangkat";
import type { PilihanKaryawan } from "@/lib/masterData";

const fieldClass =
  "w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 dark:text-white transition shadow-sm";
const labelClass = "block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2";

export type NilaiPekerjaan = {
  organisasi?: string | null;
  posisi?: string | null;
  jabatan?: string | null;
  pangkat?: string | null;
};

function cariDiDaftar(daftar: readonly string[], value: string) {
  const v = value.trim().toLowerCase();
  return daftar.find((d) => d.toLowerCase() === v);
}

/**
 * Dropdown dari daftar. Nilai lama yang tidak ada di daftar tetap bisa dipertahankan (jadi pilihan terpilih),
 * dengan keterangan "belum ada di daftar".
 */
function PilihDaftar({
  name,
  label,
  daftar,
  nilaiAwal,
  catatanDaftar,
}: {
  name: string;
  label: string;
  daftar: readonly string[];
  nilaiAwal: string;
  catatanDaftar: string;
}) {
  const awal = nilaiAwal.trim();
  const cocok = awal ? cariDiDaftar(daftar, awal) : undefined;
  const nilaiLama = awal && !cocok ? awal : "";
  const [value, setValue] = useState(cocok ?? nilaiLama);

  return (
    <div>
      <label className={labelClass}>
        {label} <span className="text-rose-500">*</span>
      </label>
      <select name={name} required value={value} onChange={(e) => setValue(e.target.value)} className={fieldClass}>
        <option value="">Pilih {label}</option>
        {daftar.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
        {nilaiLama && <option value={nilaiLama}>{nilaiLama} (nilai lama)</option>}
      </select>
      {nilaiLama && value === nilaiLama && (
        <p className="mt-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-start gap-1">
          <span className="material-symbols-outlined text-[14px] mt-px">warning</span>
          <span>
            &quot;{nilaiLama}&quot; belum ada di daftar. Pilih dari daftar, atau {catatanDaftar}.
          </span>
        </p>
      )}
      {daftar.length === 0 && (
        <p className="mt-1.5 text-[11px] font-semibold text-slate-500">Daftar {label} masih kosong. Isi dulu di menu Master Data.</p>
      )}
    </div>
  );
}

/** Organisasi, Posisi, Jabatan, Pangkat: semua wajib. Jabatan isi bebas dengan saran ketikan. */
export default function FieldPekerjaan({ pilihan, nilai = {} }: { pilihan: PilihanKaryawan; nilai?: NilaiPekerjaan }) {
  const datalistId = useId();
  return (
    <>
      <PilihDaftar
        name="organisasi"
        label="Organisasi"
        daftar={pilihan.organisasi}
        nilaiAwal={nilai.organisasi ?? ""}
        catatanDaftar="tambahkan di menu Master Data"
      />
      <PilihDaftar
        name="posisi"
        label="Posisi"
        daftar={pilihan.posisi}
        nilaiAwal={nilai.posisi ?? ""}
        catatanDaftar="tambahkan di menu Master Data"
      />
      <div>
        <label className={labelClass}>
          Jabatan <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          name="jabatan"
          required
          maxLength={50}
          list={datalistId}
          defaultValue={nilai.jabatan ?? ""}
          placeholder="mis. ADV Specialist"
          className={fieldClass}
        />
        <datalist id={datalistId}>
          {pilihan.jabatan.map((j) => (
            <option key={j} value={j} />
          ))}
        </datalist>
      </div>
      <PilihDaftar
        name="pangkat"
        label="Pangkat"
        daftar={PANGKAT_LIST}
        nilaiAwal={nilai.pangkat ?? ""}
        catatanDaftar="biarkan dulu (selama itu hak approve di Great masih dibaca dari Jabatan)"
      />
    </>
  );
}
