import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  FileBarChart,
  Package,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/useAuth";
import { hasAnyRole } from "../auth/roles";

type Metric = {
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
  variation: string;
  direction: "up" | "down";
};

const metrics: Metric[] = [];

type AlertStyle = "amber" | "indigo" | "rose";

type DashboardAlert = {
  title: string;
  description: string;
  detail: string;
  icon: LucideIcon;
  style: AlertStyle;
};

const alerts: DashboardAlert[] = [];

export function DashboardPage() {
  const { user } = useAuth();
  const canOpenInventory = user
    ? hasAnyRole(user.roles, ["ADMIN", "IT_SUPPORT"])
    : false;
  const primaryAction = canOpenInventory
    ? { href: "/activos", label: "Ver inventario", icon: Package }
    : { href: "/reportes", label: "Ver reportes", icon: FileBarChart };
  const PrimaryActionIcon = primaryAction.icon;

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Activity size={14} aria-hidden="true" />
            Panel operativo
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            Resumen de operaciones
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
            Una vista general del inventario, las solicitudes y los procesos
            operativos de tu organización.
          </p>
        </div>

        <Link
          to={primaryAction.href}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0d12] sm:self-auto"
        >
          <PrimaryActionIcon size={16} aria-hidden="true" />
          {primaryAction.label}
        </Link>
      </section>



      <section aria-label="Indicadores generales">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Indicadores generales
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-500">
            Datos de ejemplo
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            const VariationIcon =
              metric.direction === "up" ? ArrowUpRight : ArrowDownRight;

            return (
              <article
                key={metric.label}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-950/[0.02] transition-colors dark:border-white/10 dark:bg-[#11141b]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      {metric.label}
                    </p>
                    <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                      {metric.value}
                    </p>
                  </div>

                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <Icon size={19} aria-hidden="true" />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.07]">
                  <span className="text-xs text-slate-500 dark:text-slate-500">
                    {metric.description}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <VariationIcon size={14} aria-hidden="true" />
                    {metric.variation}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Atención y seguimiento
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Alertas relevantes para la operación.
            </p>
          </div>

          <Link
            to="/alertas"
            className="shrink-0 text-sm font-semibold text-indigo-700 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"
          >
            Ver alertas
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          {alerts.map((alert) => {
            const Icon = alert.icon;
            const iconStyle = {
              amber:
                "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
              indigo:
                "bg-indigo-50 text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300",
              rose:
                "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300",
            }[alert.style];

            return (
              <article
                key={alert.title}
                className="flex gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]"
              >
                <div
                  className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${iconStyle}`}
                >
                  <Icon size={19} aria-hidden="true" />
                </div>

                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {alert.title}
                  </h3>
                  <p className="mt-1 text-sm leading-5 text-slate-600 dark:text-slate-400">
                    {alert.description}
                  </p>
                  <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {alert.detail}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
