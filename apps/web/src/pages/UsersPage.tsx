import { useMemo, useState } from "react";
import {
  BriefcaseBusiness,
  CircleCheck,
  Eye,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  UserRoundCheck,
  UserRoundX,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { ROLE_LABELS, hasAnyRole, type Role } from "../auth/roles";
import { UserDetailsModal } from "../features/users/components/UserDetailsModal";
import { UserFormModal } from "../features/users/components/UserFormModal";
import { buildUserRecord, loadUsers, persistUsers } from "../features/users/userStore";
import type { UserFormValues, UserRecord, UserStatus } from "../features/users/types";

const ALL_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"];
const HR_ASSIGNABLE_ROLES: Role[] = ["HR", "MANAGER", "EMPLOYEE"];
const inputClass = "min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-200 dark:focus:border-indigo-400";

type Notice = { type: "success" | "warning"; text: string };
type StatusFilter = "ALL" | UserStatus;
type RoleFilter = "ALL" | Role;

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function StatusBadge({ status }: { status: UserStatus }) {
  const active = status === "ACTIVE";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}>
      <span className={`size-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-400"}`} />
      {active ? "Activo" : "Inactivo"}
    </span>
  );
}

function MetricCard({ label, value, caption, icon: Icon, accent }: { label: string; value: number; caption: string; icon: LucideIcon; accent: "indigo" | "emerald" | "amber" | "slate" }) {
  const styles = {
    indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    slate: "bg-slate-100 text-slate-700 dark:bg-white/[0.07] dark:text-slate-300",
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-950/[0.02] sm:p-5 dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p>
        </div>
        <div className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${styles[accent]}`}>
          <Icon size={19} aria-hidden="true" />
        </div>
      </div>
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-500">{caption}</p>
    </article>
  );
}

export default function UsersPage() {
  const { user: authenticatedUser } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>(() => loadUsers());
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRecord | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const canManageUsers = hasAnyRole(authenticatedUser?.roles ?? [], ["ADMIN", "IT_SUPPORT"]);
  const canManageAllRoles = canManageUsers;
  const assignableRoles = canManageAllRoles ? ALL_ROLES : HR_ASSIGNABLE_ROLES;

  const counts = useMemo(() => ({
    total: users.length,
    active: users.filter((item) => item.status === "ACTIVE").length,
    inactive: users.filter((item) => item.status === "INACTIVE").length,
    multiRole: users.filter((item) => item.roles.length > 1).length,
  }), [users]);

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("es-AR");
    return users.filter((item) => {
      const managerName = users.find((candidate) => candidate.id === item.managerId)?.fullName ?? "";
      const matchesQuery = !normalizedQuery || [
        item.fullName,
        item.email,
        item.department,
        item.position,
        item.address,
        item.city,
        item.province,
        managerName,
      ].some((value) => value.toLocaleLowerCase("es-AR").includes(normalizedQuery));
      const matchesStatus = statusFilter === "ALL" || item.status === statusFilter;
      const matchesRole = roleFilter === "ALL" || item.roles.includes(roleFilter);
      return matchesQuery && matchesStatus && matchesRole;
    }).sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR"));
  }, [users, query, statusFilter, roleFilter]);

  function commitUsers(nextUsers: UserRecord[], message: string) {
    setUsers(nextUsers);
    const saved = persistUsers(nextUsers);
    setNotice({
      type: saved ? "success" : "warning",
      text: saved
        ? `${message} Los cambios se guardaron en este navegador.`
        : `${message} No se pudo guardar en el almacenamiento local; los cambios permanecerán en memoria mientras esta vista siga abierta.`,
    });
  }

  function openCreateForm() {
    if (!canManageUsers) return;
    setEditingUser(null);
    setFormOpen(true);
  }

  function openEditForm(item: UserRecord) {
    if (!canManageUsers) return;
    setEditingUser(item);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingUser(null);
  }

  function handleSave(values: UserFormValues): string | null {
    if (!canManageUsers) return "Tu perfil tiene permisos de solo lectura.";
    const normalizedEmail = values.email.trim().toLocaleLowerCase("es-AR");
    const duplicateEmail = users.some((item) => item.email.toLocaleLowerCase("es-AR") === normalizedEmail && item.id !== editingUser?.id);
    if (duplicateEmail) return "Ya existe un usuario registrado con ese correo electrónico.";

    if (!values.roles.length && !(editingUser?.roles.some((role) => !assignableRoles.includes(role)) ?? false)) {
      return "Asigná al menos un rol al usuario.";
    }

    if (values.managerId && values.managerId === editingUser?.id) {
      return "Un usuario no puede ser su propio responsable.";
    }

    if (values.managerId) {
      const selectedManager = users.find((item) => item.id === values.managerId);
      const existingManager = editingUser?.managerId === values.managerId;
      if (!selectedManager || !selectedManager.roles.includes("MANAGER") || (selectedManager.status !== "ACTIVE" && !existingManager)) {
        return "Elegí un responsable activo con el rol Manager.";
      }
    }

    const lockedRoles = editingUser?.roles.filter((role) => !assignableRoles.includes(role)) ?? [];
    const record = buildUserRecord({ ...values, roles: [...new Set([...lockedRoles, ...values.roles])] }, editingUser ?? undefined);

    if (editingUser?.roles.includes("MANAGER") && !record.roles.includes("MANAGER") && users.some((item) => item.managerId === editingUser.id)) {
      return "No podés quitar el rol Manager mientras haya usuarios asociados a esta persona como responsable.";
    }

    const nextUsers = editingUser
      ? users.map((item) => item.id === editingUser.id ? record : item)
      : [record, ...users];

    commitUsers(nextUsers, editingUser ? `Se actualizaron los datos de ${record.fullName}.` : `Se registró el usuario ${record.fullName}.`);
    return null;
  }

  function toggleStatus(item: UserRecord) {
    if (!canManageUsers) return;
    if (item.id === authenticatedUser?.id) {
      setNotice({ type: "warning", text: "No podés inactivar tu propia cuenta desde esta pantalla." });
      return;
    }

    const nextStatus: UserStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const nextUsers = users.map((current) => current.id === item.id ? { ...current, status: nextStatus, updatedAt: new Date().toISOString() } : current);
    commitUsers(nextUsers, nextStatus === "ACTIVE" ? `Se reactivó a ${item.fullName}.` : `Se inactivó a ${item.fullName}. Se conserva su historial y no se elimina el registro.`);
  }

  const hasFilters = Boolean(query.trim()) || statusFilter !== "ALL" || roleFilter !== "ALL";

  function resetFilters() {
    setQuery("");
    setStatusFilter("ALL");
    setRoleFilter("ALL");
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Users size={14} aria-hidden="true" />
            Gestión de personas
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Usuarios y roles</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
            Centralizá los datos personales y laborales, los responsables directos y los permisos de acceso de cada integrante.
          </p>
        </div>
        {canManageUsers && <button type="button" onClick={openCreateForm} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0d12] sm:self-auto">
          <Plus size={17} aria-hidden="true" />Nuevo usuario
        </button>}
      </section>

      {!canManageUsers && <div role="note" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
        <span className="font-semibold text-slate-800 dark:text-slate-100">Vista de solo lectura:</span> podés consultar los datos de todos los usuarios, sin crear, editar ni inactivar registros.
      </div>}
      <div role="note" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
        <span className="font-semibold text-slate-800 dark:text-slate-200">Modo de demostración:</span> los registros se guardan en este navegador. La autenticación y las reglas de acceso definitivas deberán validarse desde la API antes de producción.
      </div>

      {notice && (
        <div role="status" className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300"}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso" className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"><X size={16} aria-hidden="true" /></button>
        </div>
      )}

      <section aria-label="Resumen de usuarios" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Usuarios registrados" value={counts.total} caption="Registros conservados en el prototipo" icon={Users} accent="indigo" />
        <MetricCard label="Activos" value={counts.active} caption="Cuentas habilitadas en el registro" icon={UserRoundCheck} accent="emerald" />
        <MetricCard label="Inactivos" value={counts.inactive} caption="Registros conservados sin baja física" icon={UserRoundX} accent="amber" />
        <MetricCard label="Con varios roles" value={counts.multiRole} caption="Personas con más de un rol asignado" icon={ShieldCheck} accent="slate" />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10 sm:px-5">
          <div className="relative w-full">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} className={`${inputClass} pl-9`} placeholder="Buscar por nombre, correo, área, puesto, dirección o responsable..." aria-label="Buscar usuarios" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Estado
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} className={`${inputClass} mt-1.5 normal-case tracking-normal`}>
                <option value="ALL">Todos los estados</option>
                <option value="ACTIVE">Activos</option>
                <option value="INACTIVE">Inactivos</option>
              </select>
            </label>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rol
              <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as RoleFilter)} className={`${inputClass} mt-1.5 normal-case tracking-normal`}>
                <option value="ALL">Todos los roles</option>
                {ALL_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
              </select>
            </label>
            <button type="button" onClick={resetFilters} disabled={!hasFilters} className="min-h-10 self-end rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]">
              Limpiar filtros
            </button>
          </div>
        </div>

        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Usuario</th>
                <th className="px-5 py-3 font-semibold">Área / puesto</th>
                <th className="px-5 py-3 font-semibold">Roles</th>
                <th className="px-5 py-3 font-semibold">Responsable</th>
                <th className="px-5 py-3 font-semibold">Estado</th>
                <th className="px-5 py-3 font-semibold">Actualizado</th>
                <th className="px-5 py-3 text-right font-semibold">{canManageUsers ? "Acciones" : "Detalle"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredUsers.map((item) => {
                const manager = users.find((candidate) => candidate.id === item.managerId);
                const isSelf = item.id === authenticatedUser?.id;
                return (
                  <tr key={item.id} className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">{item.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("es-AR")}</span>
                        <div className="min-w-0"><p className="font-semibold text-slate-900 dark:text-white">{item.fullName}{isSelf ? <span className="ml-2 text-[10px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">Vos</span> : null}</p><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.email}</p></div>
                      </div>
                    </td>
                    <td className="px-5 py-4"><p className="font-medium text-slate-800 dark:text-slate-200">{item.department || "Sin área"}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.position || "Sin puesto"}</p></td>
                    <td className="px-5 py-4"><div className="flex max-w-xs flex-wrap gap-1.5">{item.roles.map((role) => <span key={role} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">{ROLE_LABELS[role]}</span>)}</div></td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-400">{manager?.fullName ?? "Sin asignar"}{manager?.status === "INACTIVE" ? <span className="mt-1 block text-xs text-amber-600 dark:text-amber-300">Responsable inactivo</span> : null}</td>
                    <td className="px-5 py-4"><StatusBadge status={item.status} /></td>
                    <td className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">{formatDate(item.updatedAt)}</td>
                    <td className="px-5 py-4"><div className="flex justify-end gap-2">
                      {canManageUsers ? <>
                        <button type="button" onClick={() => openEditForm(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Pencil size={14} aria-hidden="true" />Editar</button>
                        <button type="button" onClick={() => toggleStatus(item)} disabled={isSelf} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]" title={isSelf ? "No podés inactivar tu propia cuenta" : undefined}>{item.status === "ACTIVE" ? "Inactivar" : "Reactivar"}</button>
                      </> : <button type="button" onClick={() => setViewingUser(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Eye size={14} aria-hidden="true" />Ver detalle</button>}
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-3 lg:hidden">
          {filteredUsers.map((item) => {
            const manager = users.find((candidate) => candidate.id === item.managerId);
            const isSelf = item.id === authenticatedUser?.id;
            return (
              <article key={item.id} className="rounded-lg border border-slate-200 p-4 dark:border-white/10">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">{item.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("es-AR")}</span>
                    <div className="min-w-0"><h2 className="font-semibold text-slate-900 dark:text-white">{item.fullName}</h2><p className="mt-1 break-all text-xs text-slate-500 dark:text-slate-400">{item.email}</p></div>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400"><BriefcaseBusiness size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span>{item.position || "Sin puesto"}<span className="mt-0.5 block text-xs">{item.department || "Sin área"}</span></span></div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400"><UserRound size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span>{manager?.fullName ?? "Sin responsable"}{manager?.status === "INACTIVE" ? <span className="mt-0.5 block text-xs text-amber-600 dark:text-amber-300">Responsable inactivo</span> : null}</span></div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400"><MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span>{[item.city, item.province].filter(Boolean).join(", ") || "Sin ubicación"}</span></div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400"><CircleCheck size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span>Actualizado {formatDate(item.updatedAt)}</span></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">{item.roles.map((role) => <span key={role} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">{ROLE_LABELS[role]}</span>)}</div>
                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                  {canManageUsers ? <>
                    <button type="button" onClick={() => openEditForm(item)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Pencil size={14} aria-hidden="true" />Editar</button>
                    <button type="button" onClick={() => toggleStatus(item)} disabled={isSelf} className="min-h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]">{item.status === "ACTIVE" ? "Inactivar" : "Reactivar"}</button>
                  </> : <button type="button" onClick={() => setViewingUser(item)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Eye size={14} aria-hidden="true" />Ver detalle</button>}
                </div>
              </article>
            );
          })}
        </div>

        {filteredUsers.length === 0 && (
          <div className="px-5 py-12 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"><Search size={20} aria-hidden="true" /></div>
            <p className="mt-3 font-medium text-slate-800 dark:text-slate-200">No se encontraron usuarios</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá con otro término o modificá los filtros seleccionados.</p>
            {hasFilters && <button type="button" onClick={resetFilters} className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-300">Limpiar filtros</button>}
          </div>
        )}
      </section>

      {canManageUsers && formOpen && <UserFormModal key={editingUser?.id ?? "new-user"} user={editingUser} users={users} assignableRoles={assignableRoles} onClose={closeForm} onSave={handleSave} />}
      {viewingUser && <UserDetailsModal user={viewingUser} managerName={users.find((item) => item.id === viewingUser.managerId)?.fullName ?? "Sin asignar"} onClose={() => setViewingUser(null)} />}
    </div>
  );
}
