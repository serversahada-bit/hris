"use client";

import { useId, useState } from "react";
import { PANGKAT_LIST, isianPekerjaan } from "@/lib/pangkat";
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
  onUbah,
}: {
  name: string;
  label: string;
  daftar: readonly string[];
  nilaiAwal: string;
  catatanDaftar: string;
  onUbah?: (value: string) => void;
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
      <select name={name} required value={value} onChange={(e) => {
          setValue(e.target.value);
          onUbah?.(e.target.value);
        }} className={fieldClass}>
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

/**
 * Pangkat dipilih dulu; isian berikutnya mengikuti pangkat (lihat isianPekerjaan):
 * Manager hanya Organisasi, SPV/Koordinator + Posisi, Staff + Posisi + Jabatan.
 * Isian yang disembunyikan tidak dikirim, jadi nilai lamanya di database tetap tersimpan.
 */
export default function FieldPekerjaan({ pilihan, nilai = {} }: { pilihan: PilihanKaryawan; nilai?: NilaiPekerjaan }) {
  const datalistId = useId();
  const [pangkat, setPangkat] = useState(nilai.pangkat ?? "");
  const isian = isianPekerjaan(pangkat);
  return (
    <>
      <PilihDaftar
        name="pangkat"
        label="Pangkat"
        daftar={PANGKAT_LIST}
        nilaiAwal={nilai.pangkat ?? ""}
        catatanDaftar="biarkan dulu (selama itu hak approve di Great masih dibaca dari Jabatan)"
        onUbah={setPangkat}
      />
      <PilihDaftar
        name="organisasi"
        label="Organisasi"
        daftar={pilihan.organisasi}
        nilaiAwal={nilai.organisasi ?? ""}
        catatanDaftar="tambahkan di menu Master Data"
      />
      {isian.posisi && (
        <PilihDaftar
          name="posisi"
          label="Posisi"
          daftar={pilihan.posisi}
          nilaiAwal={nilai.posisi ?? ""}
          catatanDaftar="tambahkan di menu Master Data"
        />
      )}
      {isian.jabatan && (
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
      )}
      {!isian.jabatan && (
        <p className="col-span-full text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-start gap-1">
          <span className="material-symbols-outlined text-[14px] mt-px">info</span>
          <span>
            {isian.posisi
              ? "SPV & Koordinator cukup Organisasi dan Posisi."
              : "Manager cukup Organisasi."}{" "}
            Gelar dibuat otomatis, mis. &quot;{isian.posisi ? `${pangkat} Customer Service` : "Manager Marketing"}&quot;.
          </span>
        </p>
      )}
    </>
  );
}
