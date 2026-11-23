import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { ApiError, errorMessage } from "../api/client";
import { passwordValid } from "../features/users/api";
export function PasswordRecoveryPage() {
  const [token, setToken] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "",
  );
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    const clearFragment = () => window.history.replaceState(null, "", window.location.pathname);
    const readLink = () => {
      const next = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (next) {
        setToken(next);
        setDone(false);
        setError("");
        setUncertain(false);
      }
      clearFragment();
    };
    clearFragment();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || uncertain) return;
    if (!passwordValid(password)) {
      setError(
        "Usá al menos 8 caracteres con mayúscula, minúscula, número y símbolo; máximo 72 bytes.",
      );
      return;
    }
    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await api.completePasswordReset(token, password);
      setDone(true);
      setToken("");
    } catch (failure) {
      const unknown =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setUncertain(unknown);
      setError(
        unknown
          ? "No pudimos confirmar el resultado. Probá iniciar sesión con la nueva contraseña antes de solicitar otra recuperación."
          : errorMessage(failure),
      );
    } finally {
      pending.current = false;
      setBusy(false);
      setPassword("");
      setConfirmation("");
    }
  }
  const input =
    "mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-white/10 dark:bg-[#0b0d12] dark:text-white";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5 dark:bg-[#080b12]">
      <section className="w-full max-w-lg space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-xl dark:border-white/10 dark:bg-[#11141b] dark:text-slate-100">
        <p className="text-sm font-bold tracking-wide text-indigo-600 dark:text-indigo-400">
          TRACK IT
        </p>
        <h1 className="text-2xl font-bold">Elegí tu nueva contraseña</h1>
        {done ? (
          <p role="status">
            Tu contraseña fue actualizada y tus sesiones anteriores quedaron
            cerradas.
          </p>
        ) : !token ? (
          <p role="alert">
            El enlace no está disponible. Solicitá uno nuevo a ADMIN o Soporte.
          </p>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              El enlace es personal, vence en 30 minutos y se utiliza una sola
              vez.
            </p>
            <label className="block text-sm font-medium">
              Nueva contraseña
              <input
                type="password"
                autoComplete="new-password"
                required
                maxLength={72}
                disabled={busy || uncertain}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={input}
              />
            </label>
            <label className="block text-sm font-medium">
              Repetir nueva contraseña
              <input
                type="password"
                autoComplete="new-password"
                required
                maxLength={72}
                disabled={busy || uncertain}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                className={input}
              />
            </label>
            {error && (
              <p
                role="alert"
                className="text-sm text-rose-600 dark:text-rose-300"
              >
                {error}
              </p>
            )}
            <button
              disabled={busy || uncertain}
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Guardando…" : "Guardar nueva contraseña"}
            </button>
          </form>
        )}
        <Link
          to="/iniciar-sesion"
          className="inline-block min-h-11 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold dark:border-white/10"
        >
          Ir a iniciar sesión
        </Link>
      </section>
    </main>
  );
}
