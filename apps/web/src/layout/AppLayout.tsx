import { useEffect, useRef, useState } from "react";
import { Bell, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router";

import { useAuth } from "../auth/useAuth";
import { ROLE_LABELS } from "../auth/roles";
import { Sidebar } from "../components/navigation/Sidebar";
import { useTheme } from "../hooks/useTheme";
import { NotificationIndicator } from "../features/notifications/NotificationIndicator";

export function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('track-it-sidebar-collapsed') === 'true'; } catch { return false; }
  });
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!sidebarOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setSidebarOpen(false); menuButton.current?.focus(); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [sidebarOpen]);
  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try { localStorage.setItem('track-it-sidebar-collapsed', String(next)); } catch {}
  }

  async function handleLogout() {
    await logout();
    setSidebarOpen(false);
    navigate("/iniciar-sesion", { replace: true });
  }

  const userInitial = user?.fullName.trim().charAt(0).toUpperCase() ?? "U";
  const roleLabel =
    user?.roles.map((role) => ROLE_LABELS[role]).join(" · ") ?? "Usuario";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0b0d12] dark:text-slate-100">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Cerrar menú de navegación"
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside id="main-navigation"
        className={[
          "fixed inset-y-0 left-0 z-50 w-[264px]",
          "border-r border-slate-200 dark:border-white/10",
          "transition-transform duration-200 ease-out",
          "lg:translate-x-0 lg:visible",
          sidebarCollapsed ? "lg:w-20" : "lg:w-[264px]",
          sidebarOpen ? "translate-x-0 visible" : "-translate-x-full invisible",
        ].join(" ")}
      >
        <Sidebar collapsed={sidebarCollapsed} onNavigate={() => setSidebarOpen(false)} />
      </aside>

      <div className={`min-h-screen ${sidebarCollapsed ? "lg:pl-20" : "lg:pl-[264px]"}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0d12]/90 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label={
                sidebarOpen
                  ? "Cerrar menú de navegación"
                  : "Abrir menú de navegación"
              }
              ref={menuButton}
              aria-controls="main-navigation"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
              className="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-300 dark:hover:bg-white/10 lg:hidden"
            >
              {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <button type="button" onClick={toggleSidebar} aria-controls="main-navigation" aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed ? "Expandir barra lateral" : "Contraer barra lateral"} title={sidebarCollapsed ? "Expandir barra lateral" : "Contraer barra lateral"} className="hidden size-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10 lg:flex">{sidebarCollapsed ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}</button>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                Plataforma de gestión IT
              </p>
              <p className="hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
                Operaciones centralizadas en un solo lugar
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Cambiar a modo claro"
                  : "Cambiar a modo oscuro"
              }
              title={
                theme === "dark"
                  ? "Cambiar a modo claro"
                  : "Cambiar a modo oscuro"
              }
              className="flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/10"
            >
              {theme === "dark" ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>

            <NavLink
              to="/notificaciones"
              aria-label="Ir a notificaciones"
              title="Notificaciones"
              className={({ isActive }) =>
                [
                  "relative flex size-10 items-center justify-center rounded-lg border",
                  "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                  isActive
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/10",
                ].join(" ")
              }
            >
              <Bell size={18} aria-hidden="true" />
              <NotificationIndicator />
            </NavLink>

            <div className="ml-1 hidden min-w-0 items-center gap-3 border-l border-slate-200 pl-3 dark:border-white/10 sm:flex sm:pl-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {userInitial}
              </div>

              <div className="hidden min-w-0 xl:block">
                <p className="max-w-40 truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                  {user?.fullName ?? "Usuario"}
                </p>
                <p className="max-w-40 truncate text-xs text-slate-500 dark:text-slate-400">
                  {roleLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-rose-300"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div key={user?.id}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
