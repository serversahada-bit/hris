"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { doLogout } from "@/app/actions/auth";
import { MENUS, menuForPath, type MenuDef, type MenuKey } from "@/lib/menus";

interface SidebarProps {
  pendingIzinCount: number;
  pendingLegalitasCount: number;
  isCollapsed?: boolean;
  /** Menu yang boleh dibuka user ini (dari lib/auth.ts). */
  menus: MenuKey[];
}

export default function Sidebar({ pendingIzinCount, pendingLegalitasCount, isCollapsed = false, menus }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activeKey = menuForPath(pathname)?.key;
  const allowed = new Set(menus);

  const visible = (section: MenuDef["section"]) =>
    MENUS.filter((m) => m.section === section && !m.tersembunyi && !m.induk && allowed.has(m.key));

  const badgeFor = (key: MenuKey) => (key === "izin" ? pendingIzinCount : key === "legalitas" ? pendingLegalitasCount : 0);

  const handleLogout = async () => {
    await doLogout();
    router.push("/");
  };

  const linkClass = (isActive: boolean) =>
    `group flex items-center ${
      isCollapsed ? "justify-center w-12 h-12 mx-auto" : "gap-3 px-4"
    } py-2.5 mb-1 rounded-sm transition-colors ${
      isActive
        ? "bg-slate-100 dark:bg-slate-700/50 text-[#3c50e0] dark:text-blue-400 font-medium"
        : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/50 hover:text-slate-700 dark:hover:text-slate-200 font-medium transition-all"
    }`;

  const iconClass = (isActive: boolean) =>
    isActive
      ? "text-[#3c50e0] dark:text-blue-400"
      : "text-slate-400 dark:text-slate-500 group-hover:text-slate-500 dark:group-hover:text-slate-300 transition-colors";

  const renderLink = (menu: MenuDef) => {
    const isActive = activeKey === menu.key;
    const badge = badgeFor(menu.key);
    return (
      <Link key={menu.key} href={menu.href} className={linkClass(isActive)} title={isCollapsed ? menu.label : undefined}>
        <span className={`material-symbols-outlined text-[20px] ${iconClass(isActive)} relative`}>
          {menu.icon}
          {isCollapsed && badge > 0 && (
            <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[#3c50e0]"></span>
          )}
        </span>
        {!isCollapsed && (
          <>
            <span className="text-[15px] whitespace-nowrap flex-1">{menu.label}</span>
            {badge > 0 && (
              <span className="h-5 w-5 rounded bg-[#3c50e0] text-white flex items-center justify-center text-[11px] font-bold">
                {badge}
              </span>
            )}
          </>
        )}
      </Link>
    );
  };

  const supportMenus = visible("support");

  return (
    <>
      {/* Header Logo */}
      <div
        className={`h-20 ${
          isCollapsed ? "px-0 justify-center" : "px-6"
        } flex items-center gap-3 border-b border-slate-100 dark:border-slate-700 shrink-0 bg-transparent`}
      >
        <div className="h-8 w-8 min-w-[32px] rounded-md flex items-center justify-center overflow-hidden">
          <Image src="/logo.png" alt="Great HRIS" width={32} height={32} className="h-8 w-8 object-contain" />
        </div>
        {!isCollapsed && (
          <div className="leading-tight whitespace-nowrap overflow-hidden">
            <div className="font-bold text-[22px] text-slate-800 dark:text-white tracking-tight flex items-center gap-1">
              Great HRIS
            </div>
            <div className="text-[12px] text-slate-400 dark:text-slate-500 font-medium">
              PT Sahada Laku Utama
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className={`flex-1 py-6 overflow-y-auto overflow-x-hidden flex flex-col bg-transparent ${isCollapsed ? 'px-2' : 'px-4'}`}>
        {!isCollapsed && (
          <div className="px-4 mb-4 text-[12px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Menu
          </div>
        )}
        {isCollapsed && <div className="mb-4"></div>} {/* Spacer when collapsed */}

        {visible("menu").map(renderLink)}

        {supportMenus.length > 0 && (
          <>
            <div className="mt-8 mb-4">
              {!isCollapsed && (
                <div className="px-4 text-[12px] font-semibold text-slate-400 uppercase tracking-wider">
                  Support
                </div>
              )}
            </div>
            {supportMenus.map(renderLink)}
          </>
        )}

        <div className="mt-auto pt-8">
          <button
            type="button"
            onClick={handleLogout}
            className={`group flex items-center ${isCollapsed ? 'justify-center w-12 h-12 mx-auto' : 'gap-3 px-4 w-full'} py-2.5 rounded-sm transition-colors text-rose-500 hover:bg-rose-50 font-medium`}
            title="Keluar Sistem"
          >
            <span className="material-symbols-outlined text-[20px]">logout</span>
            {!isCollapsed && <span className="text-[15px] whitespace-nowrap">Keluar Sistem</span>}
          </button>
        </div>
      </nav>
    </>
  );
}
