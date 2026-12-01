import { requireMenu } from "@/lib/auth";
import db from "@/lib/db";
import { ROLE_LABEL, isMenuKey, normalizeRole, type MenuKey, type Role } from "@/lib/menus";
import { bolehAturAksesPenuh, bolehKelola, bolehUbahRole, roleYangBolehDibuat, type Aktor } from "@/lib/aksesRules";
import KelolaUserClient from "./KelolaUserClient";

export const metadata = {
  title: "Kelola User - Great HRIS",
  description: "Tambah user HRIS dan atur menu yang boleh dibuka.",
};

export const revalidate = 0;

type AdminRow = {
  id: number;
  nama: string | null;
  email: string | null;
  role: string | null;
  is_aktif: number;
  akses_penuh: number;
  created_at: Date | string | null;
  pembuat: string | null;
};

export type UserItem = {
  id: number;
  nama: string;
  email: string;
  role: Role;
  roleLabel: string;
  isAktif: boolean;
  aksesPenuh: boolean;
  menus: MenuKey[];
  dibuatOleh: string | null;
  isSelf: boolean;
  bisaKelola: boolean;
  bisaUbahRole: boolean;
};

export type AktorInfo = {
  role: Role;
  menus: MenuKey[];
  roleBaru: Role[];
  bisaAturAksesPenuhAdmin: boolean;
};

export default async function KelolaUserPage() {
  const user = await requireMenu("kelola_user");
  const aktor: Aktor = { id: user.id, role: user.role, menus: user.menus };

  let items: UserItem[] = [];
  try {
    const [rows] = await db.query(
      `SELECT a.id, a.nama, a.email, a.role, a.is_aktif, a.akses_penuh, a.created_at, p.nama AS pembuat
       FROM admins a LEFT JOIN admins p ON p.id = a.created_by
       ORDER BY a.is_aktif DESC, a.nama ASC`
    );
    const [aksesRows] = await db.query("SELECT admin_id, menu_key FROM admin_menu_akses");
    const menuMap = new Map<number, MenuKey[]>();
    for (const r of aksesRows as { admin_id: number; menu_key: string }[]) {
      if (!isMenuKey(r.menu_key)) continue;
      const list = menuMap.get(r.admin_id) ?? [];
      list.push(r.menu_key);
      menuMap.set(r.admin_id, list);
    }

    items = (rows as AdminRow[]).map((row) => {
      const role = normalizeRole(row.role);
      const target = { id: row.id, role };
      return {
        id: row.id,
        nama: row.nama || "-",
        email: row.email || "-",
        role,
        roleLabel: ROLE_LABEL[role],
        isAktif: Boolean(row.is_aktif),
        aksesPenuh: role === "super_admin" || (role === "admin" && Boolean(row.akses_penuh)),
        menus: menuMap.get(row.id) ?? [],
        dibuatOleh: row.pembuat,
        isSelf: row.id === user.id,
        bisaKelola: bolehKelola(aktor, target),
        bisaUbahRole: bolehUbahRole(aktor, target),
      };
    });
  } catch (error) {
    console.error("Failed to fetch users:", error);
  }

  const aktorInfo: AktorInfo = {
    role: user.role,
    menus: user.menus,
    roleBaru: roleYangBolehDibuat(aktor),
    bisaAturAksesPenuhAdmin: bolehAturAksesPenuh(aktor, "admin"),
  };

  return <KelolaUserClient items={items} aktor={aktorInfo} />;
}
