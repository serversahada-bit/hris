import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import db from "./db";
import { ensureAksesTables } from "./aksesDb";
import { SESSION_COOKIE, verifySessionToken } from "./session";
import { MENUS, ROLE_LABEL, isMenuKey, menuBolehUntuk, normalizeRole, rapikanIzinTambahan, type MenuKey, type Role } from "./menus";

// Data Access Layer: satu-satunya tempat membaca sesi & hak akses.
// Setiap halaman, Server Action, dan Route Handler wajib lewat sini (proxy.ts hanya cek cepat cookie).

export type CurrentUser = {
  id: number;
  nama: string;
  email: string;
  role: Role;
  roleLabel: string;
  /** Super Admin, atau Admin yang belum dibatasi Super Admin. */
  aksesPenuh: boolean;
  /** Menu efektif yang boleh dibuka, urut sesuai sidebar (termasuk Dashboard & Settings). */
  menus: MenuKey[];
};

type AdminRow = {
  id: number;
  nama: string | null;
  email: string | null;
  role: string | null;
  is_aktif: number;
  akses_penuh: number;
  sesi_versi: number;
};

export async function getMenuDicentang(adminId: number): Promise<MenuKey[]> {
  const [rows] = await db.query("SELECT menu_key FROM admin_menu_akses WHERE admin_id = ?", [adminId]);
  return (rows as { menu_key: string }[]).map((r) => r.menu_key).filter(isMenuKey);
}

/** Menu efektif dari role + centang. Centang yang tidak boleh untuk role itu (mis. Kelola User untuk Staff) diabaikan. */
export function hitungMenu(role: Role, aksesPenuh: boolean, dicentang: MenuKey[]): MenuKey[] {
  if (role === "super_admin" || (role === "admin" && aksesPenuh)) {
    return MENUS.map((m) => m.key);
  }
  const allowed = new Set<MenuKey>(menuBolehUntuk(role).map((m) => m.key));
  const checked = new Set(dicentang.filter((k) => allowed.has(k)));
  return rapikanIzinTambahan(MENUS.filter((m) => m.selalu || checked.has(m.key)).map((m) => m.key));
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const cookieStore = await cookies();
  const session = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (!session) return null;

  await ensureAksesTables();
  const [rows] = await db.query(
    "SELECT id, nama, email, role, is_aktif, akses_penuh, sesi_versi FROM admins WHERE id = ? LIMIT 1",
    [session.uid]
  );
  const row = (rows as AdminRow[])[0];
  if (!row || !row.is_aktif || Number(row.sesi_versi) !== session.ver) return null;

  const role = normalizeRole(row.role);
  const aksesPenuh = role === "super_admin" || (role === "admin" && Boolean(row.akses_penuh));
  const menus = hitungMenu(role, aksesPenuh, aksesPenuh ? [] : await getMenuDicentang(row.id));

  return {
    id: row.id,
    nama: row.nama || row.email || "User",
    email: row.email ?? "",
    role,
    roleLabel: ROLE_LABEL[role],
    aksesPenuh,
    menus,
  };
});

export function punyaAkses(user: CurrentUser | null, key: MenuKey) {
  return Boolean(user?.menus.includes(key));
}

/** Untuk halaman: belum login → ke halaman login. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return user;
}

/** Untuk halaman: belum login → login; tidak punya akses menu → Dashboard. */
export async function requireMenu(key: MenuKey) {
  const user = await requireUser();
  if (!punyaAkses(user, key)) redirect("/dashboard");
  return user;
}

/** Untuk Server Action & Route Handler: null kalau belum login atau tidak punya akses menu. */
export async function getUserDenganAkses(key?: MenuKey) {
  const user = await getCurrentUser();
  if (!user) return null;
  if (key && !punyaAkses(user, key)) return null;
  return user;
}

export const PESAN_TANPA_AKSES = "Sesi berakhir atau Anda tidak punya akses ke menu ini. Silakan muat ulang halaman.";
