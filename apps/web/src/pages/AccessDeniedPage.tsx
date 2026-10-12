import { ShieldAlert } from "lucide-react";
import { Link, Navigate } from "react-router";

import { useAuth } from "../auth/useAuth";
import { getDefaultRoute, ROLE_LABELS } from "../auth/roles";
import { useTheme } from "../hooks/useTheme";

export function AccessDeniedPage() {
  const { user } = useAuth();
  useTheme(); // Aplica el tema guardado también al abrir directamente esta ruta.

  if (!user) {
    return <Navigate to="/iniciar-sesion" replace />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12 dark:bg-[#0b0d12]">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-10">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300">
          <ShieldAlert size={27} aria-hidden="true" />
        </div>

        <p className="mt-5 text-sm font-semibold text-amber-700 dark:text-amber-300">
          Acceso restringido
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
          No tenés permiso para ver esta sección
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
          Tu sesión está iniciada, pero el perfil actual no tiene habilitado este
          módulo. Si necesitás acceder, consultá con el administrador de Track IT.
        </p>

        <div className="mt-5 rounded-lg bg-slate-50 px-4 py-3 text-left dark:bg-white/[0.04]">
          <p className="text-xs text-slate-500 dark:text-slate-500">Perfil actual</p>
          <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">
            {user.roles.map((role) => ROLE_LABELS[role]).join(" · ")}
          </p>
        </div>

        <Link
          to={getDefaultRoute(user.roles)}
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#11141b]"
        >
          Volver a mi inicio
        </Link>
      </section>
    </main>
  );
}
