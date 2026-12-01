"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { resetPasswordUser, setStatusUser, simpanUser } from "@/app/actions/kelolaUser";
import { useAlert } from "@/components/AlertProvider";
import { MENU_CHECKLIST, ROLE_LABEL, labelLengkap, menuBolehUntuk, type MenuDef, type MenuKey, type Role } from "@/lib/menus";
import { menuBisaDiubah } from "@/lib/aksesRules";
import type { AktorInfo, UserItem } from "./page";

type FormState = {
  id: number;
  nama: string;
  email: string;
  password: string;
  role: Role;
  aksesPenuh: boolean;
  menus: MenuKey[];
  bisaUbahRole: boolean;
};

const inputBase =
  "w-full h-11 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-4 focus:ring-brand-500/10 focus:border-brand-300 transition";
const inputClass = `mt-2 ${inputBase}`;
const labelClass = "text-[11px] font-extrabold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400";

const roleBadge: Record<Role, string> = {
  super_admin: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  admin: "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
  staff: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};

const menuLabel = new Map(MENU_CHECKLIST.map((m) => [m.key, labelLengkap(m)]));

export default function KelolaUserClient({ items, aktor }: { items: UserItem[]; aktor: AktorInfo }) {
  const router = useRouter();
  const { showAlert } = useAlert();

  const [search, setSearch] = useState("");
  const [tampilNonaktif, setTampilNonaktif] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [resetError, setResetError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const jumlahNonaktif = items.filter((u) => !u.isAktif).length;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (u) => (tampilNonaktif || u.isAktif) && (!q || u.nama.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    );
  }, [items, search, tampilNonaktif]);

  const openCreate = () => {
    const role = aktor.roleBaru.includes("staff") ? "staff" : aktor.roleBaru[0];
    setForm({ id: 0, nama: "", email: "", password: "", role, aksesPenuh: role === "admin", menus: [], bisaUbahRole: true });
    setFormError("");
  };

  const openEdit = (u: UserItem) => {
    setForm({
      id: u.id,
      nama: u.nama,
      email: u.email === "-" ? "" : u.email,
      password: "",
      role: u.role,
      aksesPenuh: u.aksesPenuh,
      menus: u.menus,
      bisaUbahRole: u.bisaUbahRole,
    });
    setFormError("");
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form) return;
    setIsSubmitting(true);
    setFormError("");

    const result = await simpanUser(new FormData(e.currentTarget));
    if (result?.error) {
      setFormError(result.error);
    } else {
      setForm(null);
      router.refresh();
      showAlert(form.id ? "Data user tersimpan." : "User baru berhasil ditambahkan.", "success");
    }
    setIsSubmitting(false);
  };

  const handleReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setResetError("");
    setIsSubmitting(true);
    const result = await resetPasswordUser(new FormData(e.currentTarget));
    if (result?.error) {
      setResetError(result.error);
    } else {
      showAlert(`Password ${resetTarget?.nama} berhasil di-reset.`, "success");
      setResetTarget(null);
    }
    setIsSubmitting(false);
  };

  const handleStatus = async (u: UserItem) => {
    const aktif = !u.isAktif;
    const pesan = aktif
      ? `Aktifkan kembali akun "${u.nama}"?`
      : `Nonaktifkan akun "${u.nama}"? User ini tidak bisa login dan langsung keluar dari HRIS.`;
    if (!confirm(pesan)) return;

    setBusyId(u.id);
    const formData = new FormData();
    formData.set("id", String(u.id));
    formData.set("aktif", aktif ? "1" : "0");
    const result = await setStatusUser(formData);
    if (result?.error) {
      showAlert(result.error, "error");
    } else {
      router.refresh();
    }
    setBusyId(null);
  };

  const ringkasAkses = (u: UserItem) => {
    if (u.aksesPenuh) return <span className="font-bold text-emerald-600 dark:text-emerald-400">Semua menu</span>;
    const labels = u.menus.map((k) => menuLabel.get(k)).filter(Boolean) as string[];
    if (labels.length === 0) return <span className="text-slate-400">Hanya Dashboard & Settings</span>;
    const tampil = labels.slice(0, 3).join(", ");
    return (
      <span title={labels.join(", ")}>
        {tampil}
        {labels.length > 3 && <span className="text-slate-400"> +{labels.length - 3} lainnya</span>}
      </span>
    );
  };

  return (
    <div className="w-full flex flex-col gap-6 text-slate-800 dark:text-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Kelola User</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
            Akun login HRIS (terpisah dari akun absen karyawan). Staff hanya melihat menu yang dicentang; Dashboard & Settings selalu ada.
          </p>
        </div>
        {aktor.roleBaru.length > 0 && (
          <button
            onClick={openCreate}
            className="h-11 px-6 rounded-2xl font-extrabold text-white bg-gradient-to-r from-brand-700 to-brand-500 hover:opacity-95 transition shrink-0"
          >
            + Tambah User
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-slate-400">search</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau email"
            className={`${inputBase} pl-10`}
          />
        </div>
        {jumlahNonaktif > 0 && (
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={tampilNonaktif}
              onChange={(e) => setTampilNonaktif(e.target.checked)}
              className="w-4 h-4 accent-brand-600"
            />
            Tampilkan nonaktif ({jumlahNonaktif})
          </label>
        )}
      </div>

      <div className="rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-700 text-[12px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5 font-bold">User</th>
                <th className="py-3 px-4 font-bold">Role</th>
                <th className="py-3 px-4 font-bold">Akses Menu</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Dibuat oleh</th>
                <th className="py-3 px-5 font-bold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">Tidak ada user.</td>
                </tr>
              )}
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  className={`border-b border-slate-50 dark:border-slate-700/50 last:border-0 ${u.isAktif ? "" : "opacity-60"}`}
                >
                  <td className="py-3 px-5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      {u.nama}
                      {u.isSelf && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-300 text-[10px] font-extrabold uppercase">
                          Anda
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{u.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap ${roleBadge[u.role]}`}>
                      {u.roleLabel}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-[280px]">{ringkasAkses(u)}</td>
                  <td className="py-3 px-4">
                    {u.isAktif ? (
                      <span className="text-[12px] font-bold text-emerald-600 dark:text-emerald-400">Aktif</span>
                    ) : (
                      <span className="text-[12px] font-bold text-slate-500">Nonaktif</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">{u.dibuatOleh ?? "-"}</td>
                  <td className="py-3 px-5">
                    {u.bisaKelola ? (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEdit(u)}
                          className="h-8 px-3 rounded-xl bg-brand-600 text-white text-xs font-extrabold hover:bg-brand-700 transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setResetTarget(u);
                            setResetError("");
                          }}
                          className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-xs font-extrabold hover:bg-slate-50 dark:hover:bg-slate-700 transition whitespace-nowrap"
                        >
                          Reset Password
                        </button>
                        <button
                          disabled={busyId === u.id}
                          onClick={() => handleStatus(u)}
                          className={`h-8 px-3 rounded-xl text-xs font-extrabold transition disabled:opacity-60 ${
                            u.isAktif
                              ? "bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300"
                              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300"
                          }`}
                        >
                          {busyId === u.id ? "..." : u.isAktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </div>
                    ) : (
                      <div className="text-right text-[11px] text-slate-400">
                        {u.isSelf ? "Ubah lewat Settings" : "—"}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <UserFormModal
          form={form}
          setForm={setForm}
          aktor={aktor}
          error={formError}
          isSubmitting={isSubmitting}
          onSubmit={handleSubmit}
          onClose={() => setForm(null)}
        />
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setResetTarget(null)} />
          <div className="relative w-full max-w-md rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">Reset Password</h3>
              <button onClick={() => setResetTarget(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleReset} className="p-6 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Password baru untuk <b>{resetTarget.nama}</b>. User ini akan keluar dari semua perangkat dan harus login dengan password baru.
              </p>
              {resetError && (
                <div className="rounded-2xl px-4 py-3 text-sm bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-100 dark:border-rose-800/40">
                  {resetError}
                </div>
              )}
              <input type="hidden" name="id" value={resetTarget.id} />
              <div>
                <label className={labelClass}>Password Baru</label>
                <input type="password" name="password" required minLength={6} autoComplete="new-password" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Ulangi Password</label>
                <input type="password" name="konfirmasi" required minLength={6} autoComplete="new-password" className={inputClass} />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-11 flex-1 rounded-2xl bg-slate-100 dark:bg-slate-700 font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-11 flex-1 rounded-2xl font-extrabold text-white bg-gradient-to-r from-brand-700 to-brand-500 hover:opacity-95 disabled:opacity-60 transition"
                >
                  {isSubmitting ? "Menyimpan..." : "Reset Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function UserFormModal({
  form,
  setForm,
  aktor,
  error,
  isSubmitting,
  onSubmit,
  onClose,
}: {
  form: FormState;
  setForm: (f: FormState) => void;
  aktor: AktorInfo;
  error: string;
  isSubmitting: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const isBaru = form.id === 0;
  const pilihanRole: Role[] = isBaru ? aktor.roleBaru : form.bisaUbahRole ? ["admin", "staff"] : [form.role];
  const tampilAksesPenuh = form.role === "admin" && aktor.bisaAturAksesPenuhAdmin;
  const pakaiChecklist = !(form.role === "admin" && form.aksesPenuh);

  const bisaDiubah = new Set(menuBisaDiubah({ id: 0, role: aktor.role, menus: aktor.menus }, form.role));
  const daftarMenu = menuBolehUntuk(form.role);
  const dicentang = new Set(form.menus);

  const toggleMenu = (key: MenuKey) => {
    const next = new Set(dicentang);
    if (next.has(key)) {
      next.delete(key);
      // Menu induk dicabut: izin tambahannya ikut dicabut.
      for (const m of daftarMenu) if (m.induk === key) next.delete(m.key);
    } else {
      next.add(key);
    }
    setForm({ ...form, menus: [...next] });
  };

  const setSemua = (centang: boolean) => {
    const next = new Set(dicentang);
    for (const m of daftarMenu) {
      if (!bisaDiubah.has(m.key)) continue;
      if (centang) next.add(m.key);
      else next.delete(m.key);
    }
    setForm({ ...form, menus: [...next] });
  };

  const renderItem = (m: MenuDef) => {
    const terkunci = !bisaDiubah.has(m.key);
    // Izin tambahan baru bisa dicentang setelah menu induknya dicentang.
    const indukKosong = Boolean(m.induk && !dicentang.has(m.induk));
    const nonaktif = terkunci || indukKosong;
    return (
      <label
        key={m.key}
        title={
          terkunci
            ? "Anda tidak punya akses ke menu ini, jadi tidak bisa mengubahnya."
            : indukKosong
              ? "Centang menu induknya dulu."
              : undefined
        }
        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition ${m.induk ? "ml-6" : ""} ${
          nonaktif
            ? "border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 text-slate-400 cursor-not-allowed"
            : "border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50"
        }`}
      >
        <input
          type="checkbox"
          name="menu"
          value={m.key}
          checked={dicentang.has(m.key) && !indukKosong}
          disabled={nonaktif}
          onChange={() => toggleMenu(m.key)}
          className="w-4 h-4 accent-brand-600"
        />
        <span className="material-symbols-outlined text-[18px] text-slate-400">{terkunci ? "lock" : m.icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold truncate">{m.label}</span>
          {m.tersembunyi && <span className="block text-[10px] text-slate-400">Tidak tampil di sidebar</span>}
          {m.induk && <span className="block text-[10px] text-slate-400">Izin tambahan di menu induk</span>}
        </span>
      </label>
    );
  };

  const renderGroup = (judul: string, menus: MenuDef[]) =>
    menus.length > 0 && (
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">{judul}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {menus.map((m) => {
            const anak = daftarMenu.filter((c) => c.induk === m.key);
            if (anak.length === 0) return renderItem(m);
            // Menu dengan izin tambahan: induk + anak dalam satu kolom supaya terlihat satu kelompok.
            return (
              <div key={m.key} className="flex flex-col gap-2">
                {renderItem(m)}
                {anak.map(renderItem)}
              </div>
            );
          })}
        </div>
      </div>
    );

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{isBaru ? "Tambah User" : "Edit User"}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {error && (
            <div className="rounded-2xl px-4 py-3 text-sm bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-100 dark:border-rose-800/40">
              {error}
            </div>
          )}

          <input type="hidden" name="id" value={form.id} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Nama</label>
              <input
                name="nama"
                required
                maxLength={100}
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Email (untuk login)</label>
              <input
                type="email"
                name="email"
                required
                maxLength={100}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
              />
            </div>
            {isBaru && (
              <div>
                <label className={labelClass}>Password</label>
                <input
                  type="password"
                  name="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className={inputClass}
                />
              </div>
            )}
            <div>
              <label className={labelClass}>Role</label>
              {pilihanRole.length > 1 ? (
                <select
                  name="role"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value as Role;
                    setForm({ ...form, role, aksesPenuh: role === "admin" ? form.aksesPenuh || isBaru : false });
                  }}
                  className={inputClass}
                >
                  {pilihanRole.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input type="hidden" name="role" value={form.role} />
                  <div className={`${inputClass} flex items-center bg-slate-50 dark:bg-slate-900/50 text-slate-500`}>{ROLE_LABEL[form.role]}</div>
                </>
              )}
            </div>
          </div>

          {tampilAksesPenuh && (
            <label className="flex items-start gap-3 cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
              <input
                type="checkbox"
                name="akses_penuh"
                value="1"
                checked={form.aksesPenuh}
                onChange={(e) => setForm({ ...form, aksesPenuh: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-brand-600"
              />
              <span>
                <span className="block text-sm font-extrabold text-slate-900 dark:text-white">Akses penuh</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Semua menu, termasuk menu baru di kemudian hari. Hilangkan centang untuk memilih menu satu per satu.
                </span>
              </span>
            </label>
          )}

          {pakaiChecklist && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className={labelClass}>Menu yang boleh dibuka</div>
                <div className="flex gap-2 text-xs font-bold">
                  <button type="button" onClick={() => setSemua(true)} className="text-brand-600 dark:text-brand-400 hover:underline">
                    Pilih semua
                  </button>
                  <span className="text-slate-300">|</span>
                  <button type="button" onClick={() => setSemua(false)} className="text-slate-500 hover:underline">
                    Kosongkan
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2">
                Dashboard &amp; Settings selalu ada. Menu bertanda gembok tidak bisa Anda ubah karena Anda sendiri tidak punya aksesnya.
              </p>
              {renderGroup("Menu", daftarMenu.filter((m) => m.section === "menu" && !m.induk))}
              {renderGroup("Support", daftarMenu.filter((m) => m.section === "support" && !m.induk))}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-2xl bg-slate-100 dark:bg-slate-700 font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-11 flex-1 rounded-2xl font-extrabold text-white bg-gradient-to-r from-brand-700 to-brand-500 hover:opacity-95 disabled:opacity-60 transition"
            >
              {isSubmitting ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
