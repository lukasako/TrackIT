import { useMemo, useState, type FormEvent } from "react";
import { Check, KeyRound, Search, Settings2, ShieldCheck, UserRound, Users, X, type LucideIcon } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { changeDemoPassword, resetDemoPassword } from "../auth/demoCredentials";
import { ROLE_LABELS, type Role } from "../auth/roles";
import { loadUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";

const ALL_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"];
const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400 dark:disabled:bg-white/[0.03] dark:disabled:text-slate-500";
const labelClass = "block text-sm font-medium text-slate-700 dark:text-slate-300";

type Section = "PROFILE" | "SITE";
type UserStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type UserRoleFilter = "ALL" | Role;

function Notice({ tone, children }: { tone: "success" | "error" | "info"; children: string }) {
  const styles = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200",
    error: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200",
    info: "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-200",
  };
  return <div className={`rounded-lg border px-4 py-3 text-sm leading-5 ${styles[tone]}`} role="status">{children}</div>;
}

function SectionHeading({ icon: Icon, eyebrow, title, description }: { icon: LucideIcon; eyebrow: string; title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Icon size={20} aria-hidden="true" /></span>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">{eyebrow}</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-400">{description}</p>
      </div>
    </div>
  );
}

function ResetPasswordDialog({ target, onClose }: { target: UserRecord; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password.length < 8) {
      setError("La contraseña provisoria debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setSaving(true);
    try {
      await resetDemoPassword(target.id, password);
      setNotice("La contraseña se restableció. Comunicá la nueva clave al usuario por un canal seguro.");
      setPassword("");
      setConfirmation("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo restablecer la contraseña.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="w-full max-w-lg rounded-t-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl sm:p-6">
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"><KeyRound size={19} aria-hidden="true" /></span>
            <div><h2 id="reset-password-title" className="font-semibold text-slate-950 dark:text-white">Restablecer contraseña</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{target.fullName}</p><p className="text-xs text-slate-500 dark:text-slate-500">{target.email}</p></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 dark:hover:bg-white/[0.06]"><X size={18} aria-hidden="true" /></button>
        </header>
        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          {notice && <Notice tone="success">{notice}</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
          <div><label htmlFor="reset-password-new" className={labelClass}>Nueva contraseña provisoria</label><input id="reset-password-new" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} placeholder="Mínimo 8 caracteres" /></div>
          <div><label htmlFor="reset-password-confirm" className={labelClass}>Confirmar contraseña</label><input id="reset-password-confirm" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={fieldClass} /></div>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">Comunicá la contraseña provisoria al usuario por un canal seguro.</p>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.06] sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.05]">{notice ? "Cerrar" : "Cancelar"}</button>
            <button type="submit" disabled={saving || Boolean(notice)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"><Check size={16} aria-hidden="true" />{saving ? "Guardando..." : "Restablecer contraseña"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const siteAccess = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "IT_SUPPORT"));
  const [section, setSection] = useState<Section>("PROFILE");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [users, setUsers] = useState<UserRecord[]>(() => loadUsers());
  const [resetTarget, setResetTarget] = useState<UserRecord | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRoleFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>("ALL");

  const filteredUsers = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("es-AR");
    return users
      .filter((record) => record.id !== "" && (!normalized || [record.fullName, record.email, record.department, record.position].some((value) => value.toLocaleLowerCase("es-AR").includes(normalized))))
      .filter((record) => roleFilter === "ALL" || record.roles.includes(roleFilter))
      .filter((record) => statusFilter === "ALL" || record.status === statusFilter)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR"));
  }, [users, search, roleFilter, statusFilter]);

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (!user) return;
    if (newPassword.length < 8) {
      setPasswordError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("La nueva contraseña y su confirmación no coinciden.");
      return;
    }
    setSavingPassword(true);
    try {
      await changeDemoPassword(user.id, currentPassword, newPassword);
      setPasswordNotice("Tu contraseña se actualizó correctamente.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : "No se pudo actualizar la contraseña.");
    } finally {
      setSavingPassword(false);
    }
  }

  function refreshUsers() {
    setUsers(loadUsers());
  }

  if (!user) {
    return <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-400">Iniciá sesión para consultar la configuración.</div>;
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400"><Settings2 size={17} aria-hidden="true" /> Preferencias y acceso</div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Configuración</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-400">Administrá la seguridad de tu cuenta y, según tus permisos, las tareas de soporte sobre usuarios de la organización.</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-white/10" role="tablist" aria-label="Secciones de configuración">
        <button type="button" role="tab" aria-selected={section === "PROFILE"} onClick={() => setSection("PROFILE")} className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${section === "PROFILE" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.05]"}`}><UserRound size={16} aria-hidden="true" /> Mi configuración</button>
        {siteAccess && <button type="button" role="tab" aria-selected={section === "SITE"} onClick={() => setSection("SITE")} className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${section === "SITE" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.05]"}`}><ShieldCheck size={16} aria-hidden="true" /> Configuración del sitio</button>}
      </div>

      {section === "PROFILE" && (
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <section className="h-fit rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-6">
            <SectionHeading icon={UserRound} eyebrow="Cuenta corporativa" title="Mi usuario" description="Los datos de identidad y el correo de la compañía se muestran como información de solo lectura." />
            <div className="mt-6 space-y-4">
              <div><label htmlFor="settings-fullname" className={labelClass}>Nombre completo</label><input id="settings-fullname" value={user.fullName} readOnly className={fieldClass} /></div>
              <div><label htmlFor="settings-email" className={labelClass}>Correo corporativo</label><input id="settings-email" type="email" value={user.email} readOnly disabled className={fieldClass} /><p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">El correo no se puede modificar desde la configuración personal.</p></div>
              <div><label htmlFor="settings-department" className={labelClass}>Área</label><input id="settings-department" value={user.department} readOnly className={fieldClass} /></div>
              <div><span className={labelClass}>Roles de acceso</span><div className="mt-2 flex flex-wrap gap-2">{user.roles.map((role) => <span key={role} className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300">{ROLE_LABELS[role]}</span>)}</div></div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-6">
            <SectionHeading icon={KeyRound} eyebrow="Seguridad" title="Cambiar contraseña" description="Usá la contraseña provisoria que te entregó soporte y definí una nueva clave para tu cuenta." />
            <form className="mt-6 space-y-4" onSubmit={handleChangePassword}>
              {passwordNotice && <Notice tone="success">{passwordNotice}</Notice>}
              {passwordError && <Notice tone="error">{passwordError}</Notice>}
              <div><label htmlFor="settings-current-password" className={labelClass}>Contraseña actual</label><input id="settings-current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className={fieldClass} /></div>
              <div><label htmlFor="settings-new-password" className={labelClass}>Nueva contraseña</label><input id="settings-new-password" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={fieldClass} placeholder="Mínimo 8 caracteres" /></div>
              <div><label htmlFor="settings-confirm-password" className={labelClass}>Confirmar nueva contraseña</label><input id="settings-confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={fieldClass} /></div>
              <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-white/[0.06]"><button type="submit" disabled={savingPassword} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"><Check size={16} aria-hidden="true" />{savingPassword ? "Guardando..." : "Actualizar contraseña"}</button></div>
            </form>
          </section>
        </div>
      )}

      {section === "SITE" && siteAccess && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <SectionHeading icon={Users} eyebrow="Administración de acceso" title="Usuarios de la organización" description="Consultá el listado completo y establecé una contraseña provisoria cuando alguien no pueda acceder." />
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="relative block sm:col-span-3 lg:col-span-1"><span className="sr-only">Buscar usuario</span><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} className={`${fieldClass} mt-0 h-10 min-h-10 pl-9`} placeholder="Nombre, correo o área" /></label>
                <label><span className="sr-only">Filtrar por rol</span><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as UserRoleFilter)} className={`${fieldClass} mt-0 h-10 min-h-10`}><option value="ALL">Todos los roles</option>{ALL_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select></label>
                <label><span className="sr-only">Filtrar por estado</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as UserStatusFilter)} className={`${fieldClass} mt-0 h-10 min-h-10`}><option value="ALL">Todos los estados</option><option value="ACTIVE">Activo</option><option value="INACTIVE">Inactivo</option></select></label>
              </div>
            </div>
            <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10">
              <table className="min-w-[780px] w-full divide-y divide-slate-200 text-left dark:divide-white/10">
                <thead className="bg-slate-50 dark:bg-white/[0.03]"><tr>{["Usuario", "Área", "Rol", "Estado", "Acción"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{heading}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-white/[0.06] dark:bg-[#11141b]">
                  {filteredUsers.map((record) => <tr key={record.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.025]">
                    <td className="px-4 py-3.5"><p className="text-sm font-semibold text-slate-900 dark:text-white">{record.fullName}</p><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{record.email}</p></td>
                    <td className="px-4 py-3.5 text-sm text-slate-600 dark:text-slate-300">{record.department || "Sin área"}</td>
                    <td className="px-4 py-3.5"><div className="flex max-w-56 flex-wrap gap-1">{record.roles.map((role) => <span key={role} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">{ROLE_LABELS[role]}</span>)}</div></td>
                    <td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${record.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-400"}`}><span className={`size-1.5 rounded-full ${record.status === "ACTIVE" ? "bg-emerald-500" : "bg-slate-400"}`} />{record.status === "ACTIVE" ? "Activo" : "Inactivo"}</span></td>
                    <td className="px-4 py-3.5"><button type="button" onClick={() => setResetTarget(record)} disabled={record.status !== "ACTIVE"} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-200 dark:hover:border-indigo-400/20 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300"><KeyRound size={14} aria-hidden="true" /> Restablecer clave</button></td>
                  </tr>)}
                  {filteredUsers.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">No hay usuarios que coincidan con los filtros.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-col gap-2 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between"><p>{filteredUsers.length} de {users.length} usuarios</p><button type="button" onClick={refreshUsers} className="self-start rounded-md px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10">Actualizar listado</button></div>
            <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">Las cuentas inactivas no permiten iniciar sesión. Para restablecer su acceso, primero debe reactivarse la cuenta.</p>
          </section>
        </div>
      )}
      {resetTarget && <ResetPasswordDialog target={resetTarget} onClose={() => setResetTarget(null)} />}
    </div>
  );
}
