import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import {
  BookOpen,
  Download,
  KeyRound,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { api } from "../api";
import userManual from "../assets/manual-usuario-track-it.pdf";
import { errorMessage, type Profile } from "../api/client";
import { useApi } from "../hooks/useApi";
import { ROLE_LABELS } from "../auth/roles";
import { passwordValid } from "../features/users/api";
const card =
  "space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b] sm:p-6";
const field =
  "mt-1 block min-h-11 w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 dark:border-white/10";
type Session = {
  id: string;
  clientType: "WEB" | "MOBILE";
  createdAt: string;
  expiresAt: string;
};
export default function SettingsPage() {
  const profile = useApi<Profile>("/me");
  const sessions = useApi<Session[]>("/me/sessions");
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (newPassword !== confirmation || !passwordValid(newPassword)) {
      setError(
        "Confirmá una contraseña con mayúscula, minúscula, número y símbolo; entre 8 caracteres y 72 bytes.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.request("/me/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      await api.logout().catch(() => {});
      navigate("/iniciar-sesion?passwordChanged=1", { replace: true });
    } catch (failure) {
      setError(errorMessage(failure));
      setCurrentPassword("");
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.request(`/me/sessions/${id}`, { method: "DELETE" });
      sessions.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <header>
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
          <Settings size={15} />
          Mi cuenta
        </div>
        <h1 className="text-3xl font-bold">Configuración personal</h1>
        <p className="mt-2 text-sm text-slate-500">
          Consultá tu perfil y administrá la seguridad de tu cuenta.
        </p>
      </header>
      <section className={card} aria-labelledby="user-manual-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <h2
              id="user-manual-title"
              className="flex items-center gap-2 text-lg font-semibold"
            >
              <BookOpen size={19} aria-hidden="true" />
              Manual de usuario
            </h2>
            <p className="max-w-xl text-sm text-slate-500 dark:text-slate-400">
              Consultá las funciones de Track IT, los permisos de cada rol y los
              pasos para realizar tus tareas.
            </p>
          </div>
          <a
            href={userManual}
            download="Manual-de-usuario-Track-IT.pdf"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <Download size={18} aria-hidden="true" />
            Descargar manual (PDF)
          </a>
        </div>
      </section>
      {[error, profile.error, sessions.error]
        .filter(Boolean)
        .map((message, index) => (
          <p
            key={index}
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {message}
          </p>
        ))}
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <UserRound size={19} />
          Mi perfil
        </h2>
        {profile.loading && <p role="status">Cargando perfil…</p>}
        {profile.error && (
          <button onClick={profile.reload} className="underline">
            Reintentar
          </button>
        )}
        {profile.data && (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {[
              ["Nombre", profile.data.fullName],
              ["Correo", profile.data.email],
              ["Área", profile.data.department],
              ["Puesto", profile.data.position],
              ["Teléfono", profile.data.phone],
              [
                "Rol",
                profile.data.roles.map((role) => ROLE_LABELS[role]).join(", "),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-slate-500">{label}</dt>
                <dd className="mt-1 break-words font-medium">
                  {value || "Sin datos"}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound size={19} />
          Cambiar contraseña
        </h2>
        <p className="text-sm text-slate-500">
          El cambio cierra todas tus sesiones. Después deberás volver a
          ingresar.
        </p>
        <form
          onSubmit={(event) => {
            void changePassword(event);
          }}
          className="max-w-lg space-y-4"
        >
          <fieldset disabled={busy} className="space-y-4">
            <label className="block text-sm">
              Contraseña actual
              <input
                type="password"
                required
                autoComplete="current-password"
                maxLength={72}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm">
              Nueva contraseña
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm">
              Repetir nueva contraseña
              <input
                type="password"
                required
                autoComplete="new-password"
                maxLength={72}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                className={field}
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white"
            >
              {busy ? "Guardando…" : "Actualizar contraseña"}
            </button>
          </fieldset>
        </form>
      </section>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck size={19} />
          Sesiones activas
        </h2>
        {sessions.loading && <p role="status">Cargando sesiones…</p>}
        <button
          onClick={sessions.reload}
          className="text-sm text-indigo-600 dark:text-indigo-300"
        >
          Actualizar listado
        </button>
        {sessions.data?.length === 0 && <p>No hay sesiones activas.</p>}
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {sessions.data?.map((session) => (
            <li
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {session.clientType === "WEB"
                    ? "Navegador web"
                    : "Aplicación mobile"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Inicio: {new Date(session.createdAt).toLocaleString("es-AR")}{" "}
                  · Vence: {new Date(session.expiresAt).toLocaleString("es-AR")}
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  void revoke(session.id);
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10"
              >
                Cerrar sesión
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
