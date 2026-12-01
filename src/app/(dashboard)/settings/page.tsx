import { requireUser } from "@/lib/auth";
import SettingsClient from "./SettingsClient";

export const metadata = {
  title: "Settings - Great HRD Workspace",
  description: "Kelola profil dan password akun admin.",
};

export const revalidate = 0;

export default async function SettingsPage() {
  // Settings selalu terbuka untuk semua user: profil & password milik sendiri.
  const user = await requireUser();

  return <SettingsClient admin={{ id: user.id, nama: user.nama, email: user.email, role: user.roleLabel }} />;
}
