// Aturan Kelola User (hierarki Super Admin -> Admin -> Staff). Murni tanpa DB, dipakai server action & halaman.
import { menuBolehUntuk, rapikanIzinTambahan, type MenuKey, type Role } from "./menus";

export type Aktor = { id: number; role: Role; menus: MenuKey[] };
export type TargetUser = { id: number; role: Role };

/**
 * Siapa boleh mengubah user lain (edit, centang menu, reset password, nonaktifkan):
 * - Akun sendiri tidak lewat Kelola User (pakai Settings), supaya tidak bisa menambah akses untuk diri sendiri.
 * - Super Admin hanya bisa diubah dirinya sendiri (lewat Settings) atau lewat DB.
 * - Admin hanya diubah Super Admin; Staff boleh diubah Super Admin maupun Admin mana pun.
 */
export function bolehKelola(aktor: Aktor, target: TargetUser) {
  if (aktor.id === target.id) return false;
  if (target.role === "super_admin") return false;
  if (target.role === "admin") return aktor.role === "super_admin";
  return aktor.role === "super_admin" || aktor.role === "admin";
}

/** Role yang boleh dipilih saat membuat user baru. Super Admin hanya diatur lewat DB. */
export function roleYangBolehDibuat(aktor: Aktor): Role[] {
  if (aktor.role === "super_admin") return ["admin", "staff"];
  if (aktor.role === "admin") return ["staff"];
  return [];
}

/** Naik/turun Admin <-> Staff hanya oleh Super Admin. */
export function bolehUbahRole(aktor: Aktor, target: TargetUser) {
  return aktor.role === "super_admin" && bolehKelola(aktor, target);
}

/** "Akses penuh" hanya berlaku untuk Admin dan hanya Super Admin yang bisa mengaturnya. */
export function bolehAturAksesPenuh(aktor: Aktor, targetRole: Role) {
  return aktor.role === "super_admin" && targetRole === "admin";
}

/** Menu yang boleh dicentang/dicabut aktor untuk role target: hanya menu yang aktor sendiri punya. */
export function menuBisaDiubah(aktor: Aktor, targetRole: Role): MenuKey[] {
  const punya = new Set(aktor.menus);
  return menuBolehUntuk(targetRole)
    .map((m) => m.key)
    .filter((k) => punya.has(k));
}

/**
 * Hasil centang yang disimpan: centang lama di menu yang terkunci untuk aktor tetap dipertahankan,
 * menu yang bisa diubah aktor mengikuti permintaan, dan menu yang tidak boleh untuk role target dibuang.
 */
export function gabungMenu(aktor: Aktor, targetRole: Role, lama: MenuKey[], diminta: MenuKey[]): MenuKey[] {
  const bolehUntukTarget = new Set(menuBolehUntuk(targetRole).map((m) => m.key));
  const bisaDiubah = new Set(menuBisaDiubah(aktor, targetRole));
  const hasil = new Set<MenuKey>();
  for (const k of lama) if (bolehUntukTarget.has(k) && !bisaDiubah.has(k)) hasil.add(k);
  for (const k of diminta) if (bisaDiubah.has(k)) hasil.add(k);
  // Izin tambahan (mis. Export Excel) ikut hilang kalau menu induknya tidak dicentang.
  return rapikanIzinTambahan([...hasil]);
}
