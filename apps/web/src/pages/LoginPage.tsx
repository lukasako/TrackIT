import { useState, type FormEvent } from "react";
import {
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router";

import { useAuth } from "../auth/useAuth";
import { getDemoAccounts } from "../auth/mockAuthService";
import { getDefaultRoute } from "../auth/roles";
import { useTheme } from "../hooks/useTheme";

export function LoginPage() {
  const { login, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const demoAccounts = getDemoAccounts();

  if (user) {
    return <Navigate to={getDefaultRoute(user.roles)} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const authenticatedUser = await login(email, password);
      const navigationState = location.state as { from?: string } | null;
      const requestedPath = navigationState?.from;
      const safeRequestedPath =
        requestedPath?.startsWith("/") && !requestedPath.startsWith("//")
          ? requestedPath
          : undefined;

      navigate(safeRequestedPath ?? getDefaultRoute(authenticatedUser.roles), {
        replace: true,
      });
    } catch {
      setError(
        "No pudimos validar el acceso. Revisá el correo y la contraseña e intentá nuevamente.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0b0d12] dark:text-slate-100">
      <div className="flex min-h-screen flex-col lg:grid lg:grid-cols-[1.02fr_0.98fr]">
        <section className="relative hidden flex-col justify-between overflow-hidden bg-[#101321] p-10 text-white lg:flex xl:p-14">
          <div className="pointer-events-none absolute -right-32 -top-28 size-[28rem] rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 -left-20 size-[28rem] rounded-full bg-sky-500/10 blur-3xl" />

          <div className="relative flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-950/30">
              <Boxes size={23} aria-hidden="true" />
            </div>
            <div>
              <p className="text-xl font-bold tracking-tight">
                Track <span className="text-indigo-300">IT</span>
              </p>
              <p className="text-xs text-slate-400">Gestión tecnológica</p>
            </div>
          </div>

          <div className="relative max-w-xl py-14">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-indigo-200">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Operaciones centralizadas
            </span>

            <h1 className="mt-7 text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
              Tu operación IT,
              <span className="mt-2 block text-indigo-300">más clara y conectada.</span>
            </h1>

            <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">
              Inventario, asignaciones, solicitudes y seguimiento operativo en un
              solo lugar. Menos tareas dispersas, más trazabilidad para tu equipo.
            </p>

            <div className="mt-9 space-y-4">
              {[
                "Historial de asignaciones y devoluciones",
                "Seguimiento de solicitudes y envíos",
                "Información organizada según cada rol",
              ].map((benefit) => (
                <div key={benefit} className="flex items-center gap-3 text-sm text-slate-200">
                  <CheckCircle2
                    size={18}
                    className="shrink-0 text-emerald-300"
                    aria-hidden="true"
                  />
                  {benefit}
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex items-center justify-between gap-4 border-t border-white/10 pt-5 text-xs text-slate-500">
            <span>Track IT · Plataforma de gestión IT</span>
            <span>Prototipo de interfaz</span>
          </div>
        </section>

        <section className="flex flex-1 flex-col px-5 py-5 sm:px-8 lg:px-10">
          <header className="flex items-center justify-between lg:justify-end">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Boxes size={20} aria-hidden="true" />
              </div>
              <span className="font-bold tracking-tight text-slate-950 dark:text-white">
                Track <span className="text-indigo-600 dark:text-indigo-400">IT</span>
              </span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              className="flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/10"
            >
              {theme === "dark" ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>
          </header>

          <div className="mx-auto my-auto w-full max-w-md py-8">
            <div className="mb-8">
              <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                <ShieldCheck size={24} aria-hidden="true" />
              </div>

              <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                Te damos la bienvenida
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                Iniciar sesión
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
                Ingresá tus credenciales para continuar a Track IT.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate={false}>
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail
                    size={18}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    inputMode="email"
                    placeholder="nombre@empresa.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError("");
                    }}
                    required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                    className="min-h-12 w-full rounded-lg border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-white/10 dark:bg-[#11141b] dark:text-white dark:placeholder:text-slate-600 dark:focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Contraseña
                  </label>
                </div>

                <div className="relative">
                  <LockKeyhole
                    size={18}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Ingresá tu contraseña"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setError("");
                    }}
                    required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                    className="min-h-12 w-full rounded-lg border border-slate-200 bg-white py-3 pl-11 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-white/10 dark:bg-[#11141b] dark:text-white dark:placeholder:text-slate-600 dark:focus:border-indigo-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-white/10"
                  >
                    {showPassword ? (
                      <EyeOff size={17} aria-hidden="true" />
                    ) : (
                      <Eye size={17} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !email.trim() || !password}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-[#0b0d12]"
              >
                {isSubmitting ? "Validando acceso…" : "Ingresar a Track IT"}
              </button>
            </form>

            <section className="mt-7 rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-400/15 dark:bg-indigo-500/[0.06]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Cuentas de demostración
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">
                    Seleccioná un perfil ficticio para completar el formulario.
                  </p>
                </div>
                <span className="rounded-md bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:bg-white/10 dark:text-indigo-300">
                  Demo
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {demoAccounts.map((account) => (
                  <button
                    key={account.id}
                    type="button"
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                      setError("");
                    }}
                    className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.07]"
                  >
                    <span className="min-w-0 truncate">{account.label}</span>
                    <span className="shrink-0 text-indigo-700 dark:text-indigo-300">
                      Usar
                    </span>
                  </button>
                ))}
              </div>

              <p className="mt-3 text-[11px] leading-5 text-slate-500 dark:text-slate-500">
                Solo para desarrollo local. Esta pantalla no se conecta aún con
                el servicio real de autenticación.
              </p>
            </section>

            <p className="mt-8 text-center text-xs leading-5 text-slate-500 dark:text-slate-500">
              Al continuar, accederás según los permisos del perfil de demostración seleccionado.
            </p>
          </div>

          <footer className="mt-auto py-4 text-center text-xs text-slate-500 dark:text-slate-600">
            Track IT · Prototipo de interfaz
          </footer>
        </section>
      </div>
    </main>
  );
}
