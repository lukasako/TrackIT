import {
  Activity,
  Bell,
  Boxes,
  ClipboardList,
  FileBarChart,
  FolderCog,
  MapPinned,
  Package,
  Settings,
  Truck,
  Users,
  UserRoundCog,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router";

import { useAuth } from "../../auth/useAuth";
import { NotificationIndicator } from "../../features/notifications/NotificationIndicator";
import { hasAnyRole, type Role } from "../../auth/roles";

type NavigationItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  allowedRoles: Role[];
};

type NavigationGroup = {
  label: string;
  items: NavigationItem[];
};

type SidebarProps = {
  onNavigate?: () => void;
  collapsed?: boolean;
};

const navigationGroups: NavigationGroup[] = [
  {
    label: "General",
    items: [
      {
        label: "Panel operativo",
        to: "/",
        icon: Activity,
        end: true,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
    ],
  },
  {
    label: "Gestión",
    items: [
      {
        label: "Activos",
        to: "/activos",
        icon: Package,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
      {
        label: "Categorías de activos",
        to: "/categorias-activos",
        icon: FolderCog,
        allowedRoles: ["ADMIN", "IT_SUPPORT"],
      },
      {
        label: "Usuarios",
        to: "/usuarios",
        icon: Users,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
      {
        label: "Asignaciones",
        to: "/asignaciones",
        icon: ClipboardList,
        allowedRoles: ["ADMIN", "IT_SUPPORT"],
      },
      {
        label: "Ingresos y egresos",
        to: "/ciclo-empleado",
        icon: UserRoundCog,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
    ],
  },
  {
    label: "Operaciones",
    items: [
      {
        label: "Envíos",
        to: "/envios",
        icon: Truck,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"],
      },
      {
        label: "Solicitudes",
        to: "/solicitudes",
        icon: Workflow,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"],
      },
      {
        label: "Notificaciones",
        to: "/notificaciones",
        icon: Bell,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"],
      },
      {
        label: "Mapa de ubicaciones",
        to: "/mapa",
        icon: MapPinned,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
    ],
  },
  {
    label: "Control",
    items: [
      {
        label: "Alertas",
        to: "/alertas",
        icon: Activity,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
      {
        label: "Reportes",
        to: "/reportes",
        icon: FileBarChart,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"],
      },
      {
        label: "Configuración",
        to: "/configuracion",
        icon: Settings,
        allowedRoles: ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"],
      },
    ],
  },
];

export function Sidebar({ onNavigate, collapsed = false }: SidebarProps) {
  const { user } = useAuth();

  const visibleGroups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => user && hasAnyRole(user.roles, item.allowedRoles),
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#11141b]">
      <div className="flex h-20 items-center gap-3 border-b border-slate-200 px-5 dark:border-white/10">
        <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
          <Boxes size={22} strokeWidth={2.2} aria-hidden="true" />
        </div>

        <div className={collapsed ? "min-w-0 lg:hidden" : "min-w-0"}>
          <p className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
            Track <span className="text-indigo-600 dark:text-indigo-400">IT</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gestión tecnológica
          </p>
        </div>
      </div>

      <nav
        aria-label="Navegación principal"
        className="flex-1 space-y-7 overflow-y-auto px-3 py-6"
      >
        {visibleGroups.map((group) => (
          <section key={group.label}>
            <h2 className={`mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 ${collapsed ? "lg:sr-only" : ""}`}>
              {group.label}
            </h2>

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.to}
                    aria-label={item.label}
                    title={collapsed ? item.label : undefined}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      [
                        "group flex items-center gap-3 rounded-lg px-3 py-2.5",
                        collapsed ? "lg:justify-center" : "",
                        "text-sm font-medium transition-colors duration-150",
                        "focus-visible:outline-none focus-visible:ring-2",
                        "focus-visible:ring-indigo-500",
                        isActive
                          ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white",
                      ].join(" ")
                    }
                  >
                    <span className="relative shrink-0">
                      <Icon
                        size={18}
                        strokeWidth={1.9}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                      {item.to === "/notificaciones" && <NotificationIndicator />}
                    </span>
                    <span className={collapsed ? "lg:sr-only" : undefined}>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </section>
        ))}
      </nav>

      <div className={`border-t border-slate-200 p-4 dark:border-white/10 ${collapsed ? "lg:hidden" : ""}`}>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.04]">
          <div className="mb-1 flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Track IT
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-500">
            Acceso según tu rol
          </p>
        </div>
      </div>
    </div>
  );
}
