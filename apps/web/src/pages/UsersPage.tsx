import { useEffect, useState } from "react";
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
import { ROLE_LABELS, type Role } from "../auth/roles";
import { UserDetailsModal } from "../features/users/components/UserDetailsModal";
import { ResetPasswordModal } from "../features/users/components/ResetPasswordModal";
import { UserFormModal } from "../features/users/components/UserFormModal";
import { api } from "../api";
import { errorMessage } from "../api/client";
import { useApi } from "../hooks/useApi";
import {
  assignableRoles as rolesForActor,
  canEditUser,
  canResetPassword,
  userInput,
  userRecord,
  type ApiUser,
  type Page,
} from "../features/users/api";
import type {
  UserFormValues,
  UserRecord,
  UserStatus,
} from "../features/users/types";

const ALL_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"];
const inputClass =
  "min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-200 dark:focus:border-indigo-400";

type Notice = { type: "success" | "warning"; text: string };
type StatusFilter = "ALL" | UserStatus;
type RoleFilter = "ALL" | Role;

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function StatusBadge({ status }: { status: UserStatus }) {
  const active = status === "ACTIVE";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}
    >
      <span
        className={`size-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-400"}`}
      />
      {active ? "Activo" : "Inactivo"}
    </span>
  );
}

function MetricCard({
  label,
  value,
  caption,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number | undefined;
  caption: string;
  icon: LucideIcon;
  accent: "indigo" | "emerald" | "amber" | "slate";
}) {
  const styles = {
    indigo:
      "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    emerald:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    amber:
      "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    slate:
      "bg-slate-100 text-slate-700 dark:bg-white/[0.07] dark:text-slate-300",
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-950/[0.02] sm:p-5 dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            {value ?? "—"}
          </p>
        </div>
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${styles[accent]}`}
        >
          <Icon size={19} aria-hidden="true" />
        </div>
      </div>
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-500">
        {caption}
      </p>
    </article>
  );
}

export default function UsersPage() {
  const { user: authenticatedUser } = useAuth();
  const actorRole = authenticatedUser!.roles[0];
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ApiUser | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRecord | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<UserRecord | null>(null);
  const [roleTarget, setRoleTarget] = useState<ApiUser | null>(null);
  const [nextRole, setNextRole] = useState<Role>("EMPLOYEE");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [managers, setManagers] = useState<UserRecord[]>([]);
  const [loadedDirectory, setLoadedDirectory] = useState(-1);
  const [managerError, setManagerError] = useState("");
  const [directoryRevision, setDirectoryRevision] = useState(0);
  const canManageUsers = ["ADMIN", "IT_SUPPORT", "HR"].includes(actorRole);
  const canAdministerUsers = ["ADMIN", "IT_SUPPORT"].includes(actorRole);
  const assignableRoles = rolesForActor(actorRole);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void (async () => {
      const directory: UserRecord[] = [];
      let index = 0,
        totalPages = 1;
      while (index < totalPages) {
        const result = await api.request<Page<ApiUser>>(
          `/users?role=MANAGER&size=100&page=${index}`,
          { signal: controller.signal },
        );
        directory.push(...result.items.map(userRecord));
        totalPages = result.totalPages;
        index++;
      }
      if (active) {
        setManagers(directory);
        setManagerError("");
        setLoadedDirectory(directoryRevision);
      }
    })().catch((error) => {
      if (active) {
        setManagerError(errorMessage(error));
        setLoadedDirectory(directoryRevision);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [directoryRevision, authenticatedUser!.id]);
  const params = new URLSearchParams({
    page: String(page),
    size: "20",
    sort: "fullName",
    direction: "asc",
  });
  if (search) params.set("q", search);
  if (statusFilter !== "ALL") params.set("status", statusFilter);
  if (roleFilter !== "ALL") params.set("role", roleFilter);
  const result = useApi<Page<ApiUser>>(`/users?${params}`);
  const total = useApi<Page<ApiUser>>("/users?size=1");
  const active = useApi<Page<ApiUser>>("/users?size=1&status=ACTIVE");
  const inactive = useApi<Page<ApiUser>>("/users?size=1&status=INACTIVE");
  const managerCount = useApi<Page<ApiUser>>("/users?size=1&role=MANAGER");
  const counts = {
    total: total.data?.totalElements,
    active: active.data?.totalElements,
    inactive: inactive.data?.totalElements,
    managers: managerCount.data?.totalElements,
  };
  const filteredUsers = result.data?.items.map(userRecord) ?? [];
  const users = [
    ...new Map(
      [...filteredUsers, ...managers].map((user) => [user.id, user]),
    ).values(),
  ];
  const directoryReady = loadedDirectory === directoryRevision && !managerError;
  function reload() {
    result.reload();
    total.reload();
    active.reload();
    inactive.reload();
    managerCount.reload();
    setDirectoryRevision((value) => value + 1);
  }
  function openCreateForm() {
    if (canAdministerUsers && directoryReady) {
      setEditingUser(null);
      setFormOpen(true);
    }
  }
  async function openEditForm(item: UserRecord) {
    if (busy || !canEditUser(actorRole, item.roles[0])) return;
    setBusy(true);
    try {
      setEditingUser(await api.request<ApiUser>(`/users/${item.id}`));
      setFormOpen(true);
    } catch (error) {
      setNotice({ type: "warning", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  function closeForm() {
    setFormOpen(false);
    setEditingUser(null);
  }
  async function handleSave(values: UserFormValues): Promise<string | null> {
    if (!canManageUsers || (!editingUser && !canAdministerUsers)) return "No tenés permisos para esta acción.";
    const input = userInput(values, editingUser);
    try {
      await api.request<ApiUser>(
        editingUser ? `/users/${editingUser.id}` : "/users",
        {
          method: editingUser ? "PUT" : "POST",
          body: JSON.stringify(
            editingUser
              ? input
              : { ...input, password: values.password, role: values.roles[0] },
          ),
        },
      );
      setNotice({
        type: "success",
        text: editingUser
          ? "Datos del usuario actualizados."
          : "Usuario creado. Ya puede iniciar sesión con su contraseña inicial.",
      });
      if (editingUser?.id === authenticatedUser!.id)
        await api.syncProfile().catch(() => {
          setNotice({
            type: "warning",
            text: "Los datos se guardaron. Recargá la página para actualizar el perfil de tu sesión.",
          });
        });
      reload();
      return null;
    } catch (error) {
      return errorMessage(error);
    }
  }
  async function toggleStatus(item: UserRecord) {
    if (
      busy ||
      item.id === authenticatedUser!.id ||
      !canEditUser(actorRole, item.roles[0]) ||
      (actorRole === "HR" && item.status !== "ACTIVE")
    )
      return;
    setBusy(true);
    try {
      await api.request(`/users/${item.id}/status`, {
        method: "PUT",
        body: JSON.stringify({
          status: item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
        }),
      });
      setNotice({ type: "success", text: "Estado del usuario actualizado." });
      reload();
    } catch (error) {
      setNotice({ type: "warning", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  async function openRole(item: UserRecord) {
    if (!canAdministerUsers || busy || !canEditUser(actorRole, item.roles[0])) return;
    setBusy(true);
    try {
      const target = await api.request<ApiUser>(`/users/${item.id}`);
      setRoleTarget(target);
      setNextRole(target.role);
    } catch (error) {
      setNotice({ type: "warning", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  async function changeRole() {
    if (!roleTarget || busy) return;
    setBusy(true);
    try {
      await api.request(`/users/${roleTarget.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: nextRole }),
      });
      if (roleTarget.id === authenticatedUser!.id) {
        await api.logout();
        return;
      }
      setRoleTarget(null);
      setNotice({
        type: "success",
        text: "Rol actualizado. Los permisos se aplican inmediatamente.",
      });
      reload();
    } catch (error) {
      setNotice({ type: "warning", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(password: string): Promise<string | null> {
    if (!passwordTarget) return "Seleccioná un usuario.";
    try {
      await api.request(`/users/${passwordTarget.id}/password`, {
        method: "PUT",
        body: JSON.stringify({ newPassword: password }),
      });
      setPasswordTarget(null);
      if (passwordTarget.id === authenticatedUser!.id) {
        await api.logout();
        return null;
      }
      setNotice({
        type: "success",
        text: "Contraseña restablecida. Se cerraron todas las sesiones del usuario.",
      });
      reload();
      return null;
    } catch (error) {
      return errorMessage(error);
    }
  }
  function passwordButton(item: UserRecord) {
    if (
      !canResetPassword(
        actorRole,
        authenticatedUser!.id,
        item.roles[0],
        item.id,
      )
    )
      return null;
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => setPasswordTarget(item)}
        className="min-h-9 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
      >
        Restablecer contraseña
      </button>
    );
  }

  const hasFilters =
    Boolean(query.trim()) || statusFilter !== "ALL" || roleFilter !== "ALL";

  function resetFilters() {
    setPage(0);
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            Usuarios y roles
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
            Centralizá los datos personales y laborales, los responsables
            directos y los permisos de acceso de cada integrante.
          </p>
        </div>
        {canAdministerUsers && (
          <button
            type="button"
            onClick={openCreateForm}
            disabled={busy || !directoryReady}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0d12] sm:self-auto"
          >
            <Plus size={17} aria-hidden="true" />
            Nuevo usuario
          </button>
        )}
      </section>

      {actorRole === "HR" && (
        <p role="note" className="text-sm text-slate-600 dark:text-slate-400">
          Podés editar e inactivar cuentas de Recursos Humanos, Manager y Empleado.
          Las altas, reactivaciones, roles y contraseñas corresponden a ADMIN o Soporte IT.
          La inactivación no devuelve automáticamente los equipos asignados.
        </p>
      )}
      {!canManageUsers && (
        <div
          role="note"
          className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
        >
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Vista de solo lectura:
          </span>{" "}
          podés consultar los usuarios autorizados para tu perfil, sin crear,
          editar ni inactivar registros.
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300"}`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Cerrar aviso"
            className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {result.loading && <p role="status">Cargando usuarios…</p>}
      {[
        result.error,
        managerError,
        total.error,
        active.error,
        inactive.error,
        managerCount.error,
      ]
        .filter(Boolean)
        .map((error, index) => (
          <div
            key={index}
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {error}{" "}
            <button onClick={reload} className="underline">
              Reintentar
            </button>
          </div>
        ))}
      <section
        aria-label="Resumen de usuarios"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Usuarios registrados"
          value={counts.total}
          caption="Total de usuarios autorizados"
          icon={Users}
          accent="indigo"
        />
        <MetricCard
          label="Activos"
          value={counts.active}
          caption="Cuentas habilitadas en el registro"
          icon={UserRoundCheck}
          accent="emerald"
        />
        <MetricCard
          label="Inactivos"
          value={counts.inactive}
          caption="Registros conservados sin baja física"
          icon={UserRoundX}
          accent="amber"
        />
        <MetricCard
          label="Responsables"
          value={counts.managers}
          caption="Usuarios con rol Manager"
          icon={ShieldCheck}
          accent="slate"
        />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10 sm:px-5">
          <div className="relative w-full">
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              maxLength={160}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={`${inputClass} pl-9`}
              placeholder="Buscar por nombre, correo, área o puesto..."
              aria-label="Buscar usuarios"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Estado
              <select
                value={statusFilter}
                onChange={(event) => {
                  setPage(0);
                  setStatusFilter(event.target.value as StatusFilter);
                }}
                className={`${inputClass} mt-1.5 normal-case tracking-normal`}
              >
                <option value="ALL">Todos los estados</option>
                <option value="ACTIVE">Activos</option>
                <option value="INACTIVE">Inactivos</option>
              </select>
            </label>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rol
              <select
                value={roleFilter}
                onChange={(event) => {
                  setPage(0);
                  setRoleFilter(event.target.value as RoleFilter);
                }}
                className={`${inputClass} mt-1.5 normal-case tracking-normal`}
              >
                <option value="ALL">Todos los roles</option>
                {ALL_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasFilters}
              className="min-h-10 self-end rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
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
                <th className="px-5 py-3 text-right font-semibold">
                  {canManageUsers ? "Acciones" : "Detalle"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredUsers.map((item) => {
                const manager = users.find(
                  (candidate) => candidate.id === item.managerId,
                );
                const isSelf = item.id === authenticatedUser?.id;
                return (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {item.fullName
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((part) => part[0])
                            .join("")
                            .toLocaleUpperCase("es-AR")}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {item.fullName}
                            {isSelf ? (
                              <span className="ml-2 text-[10px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">
                                Vos
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {item.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {item.department || "Sin área"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {item.position || "Sin puesto"}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex max-w-xs flex-wrap gap-1.5">
                        {item.roles.map((role) => (
                          <span
                            key={role}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                          >
                            {ROLE_LABELS[role]}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-400">
                      {manager?.fullName ?? "Sin asignar"}
                      {manager?.status === "INACTIVE" ? (
                        <span className="mt-1 block text-xs text-amber-600 dark:text-amber-300">
                          Responsable inactivo
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(item.updatedAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap justify-end gap-2">
                        {passwordButton(item)}
                        {canManageUsers &&
                        canEditUser(actorRole, item.roles[0]) ? (
                          <>
                            <button
                              type="button"
                              disabled={busy || !directoryReady}
                              onClick={() => {
                                void openEditForm(item);
                              }}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                            >
                              <Pencil size={14} aria-hidden="true" />
                              Editar
                            </button>
                            {canAdministerUsers && (<button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                void openRole(item);
                              }}
                              className="rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-white/10"
                            >
                              Cambiar rol
                            </button>)}
                            <button
                              type="button"
                              onClick={() => {
                                void toggleStatus(item);
                              }}
                              disabled={isSelf || busy || (actorRole === "HR" && item.status !== "ACTIVE")}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                              title={
                                isSelf
                                  ? "No podés inactivar tu propia cuenta"
                                  : undefined
                              }
                            >
                              {item.status === "ACTIVE"
                                ? "Inactivar"
                                : "Reactivar"}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewingUser(item)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                          >
                            <Eye size={14} aria-hidden="true" />
                            Ver detalle
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-3 lg:hidden">
          {filteredUsers.map((item) => {
            const manager = users.find(
              (candidate) => candidate.id === item.managerId,
            );
            const isSelf = item.id === authenticatedUser?.id;
            return (
              <article
                key={item.id}
                className="rounded-lg border border-slate-200 p-4 dark:border-white/10"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {item.fullName
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join("")
                        .toLocaleUpperCase("es-AR")}
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900 dark:text-white">
                        {item.fullName}
                      </h2>
                      <p className="mt-1 break-all text-xs text-slate-500 dark:text-slate-400">
                        {item.email}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                    <BriefcaseBusiness
                      size={16}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span>
                      {item.position || "Sin puesto"}
                      <span className="mt-0.5 block text-xs">
                        {item.department || "Sin área"}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                    <UserRound
                      size={16}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span>
                      {manager?.fullName ??
                        (item.managerId === authenticatedUser?.id
                          ? authenticatedUser.fullName
                          : item.managerId
                            ? "Responsable registrado"
                            : "Sin responsable")}
                      {manager?.status === "INACTIVE" ? (
                        <span className="mt-0.5 block text-xs text-amber-600 dark:text-amber-300">
                          Responsable inactivo
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                    <MapPin
                      size={16}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span>
                      {[item.city, item.province].filter(Boolean).join(", ") ||
                        "Sin ubicación"}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                    <CircleCheck
                      size={16}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span>Actualizado {formatDate(item.updatedAt)}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {item.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                    >
                      {ROLE_LABELS[role]}
                    </span>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                  {passwordButton(item)}
                  {canManageUsers && canEditUser(actorRole, item.roles[0]) ? (
                    <>
                      <button
                        type="button"
                        disabled={busy || !directoryReady}
                        onClick={() => {
                          void openEditForm(item);
                        }}
                        className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Editar
                      </button>
                      {canAdministerUsers && (<button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void openRole(item);
                        }}
                        className="rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-white/10"
                      >
                        Cambiar rol
                      </button>)}
                      <button
                        type="button"
                        onClick={() => {
                          void toggleStatus(item);
                        }}
                        disabled={isSelf || busy || (actorRole === "HR" && item.status !== "ACTIVE")}
                        className="min-h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                      >
                        {item.status === "ACTIVE" ? "Inactivar" : "Reactivar"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewingUser(item)}
                      className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                    >
                      <Eye size={14} aria-hidden="true" />
                      Ver detalle
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {!result.loading && !result.error && filteredUsers.length === 0 && (
          <div className="px-5 py-12 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
              <Search size={20} aria-hidden="true" />
            </div>
            <p className="mt-3 font-medium text-slate-800 dark:text-slate-200">
              No se encontraron usuarios
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Probá con otro término o modificá los filtros seleccionados.
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-300"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </section>

      {result.data && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>
            {result.data.totalElements} usuarios · Página {page + 1} de{" "}
            {Math.max(1, result.data.totalPages)}
          </span>
          <div className="flex gap-3">
            <button
              disabled={page === 0 || result.loading}
              onClick={() => setPage((value) => value - 1)}
            >
              Anterior
            </button>
            <button
              disabled={page + 1 >= result.data.totalPages || result.loading}
              onClick={() => setPage((value) => value + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
      {passwordTarget && (
        <ResetPasswordModal
          user={passwordTarget}
          onClose={() => setPasswordTarget(null)}
          onSave={resetPassword}
        />
      )}
      {roleTarget && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Cambiar rol"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 dark:bg-[#11141b]">
            <h2 className="text-lg font-semibold">
              Cambiar rol de {roleTarget.fullName}
            </h2>
            <p className="text-sm text-slate-500">
              El nuevo rol reemplaza al anterior. Si cambiás tu propio rol
              deberás volver a ingresar.
            </p>
            <select
              aria-label="Nuevo rol"
              value={nextRole}
              disabled={busy}
              onChange={(event) => setNextRole(event.target.value as Role)}
              className={inputClass}
            >
              {assignableRoles.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
            {notice?.type === "warning" && <p role="alert">{notice.text}</p>}
            <div className="flex justify-end gap-3">
              <button disabled={busy} onClick={() => setRoleTarget(null)}>
                Cancelar
              </button>
              <button
                disabled={busy || nextRole === roleTarget.role}
                onClick={() => {
                  void changeRole();
                }}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white"
              >
                {busy ? "Guardando…" : "Cambiar rol"}
              </button>
            </div>
          </div>
        </section>
      )}
      {canManageUsers && formOpen && (
        <UserFormModal
          key={editingUser?.id ?? "new-user"}
          user={editingUser}
          users={users}
          assignableRoles={assignableRoles}
          onClose={closeForm}
          onSave={handleSave}
        />
      )}
      {viewingUser && (
        <UserDetailsModal
          user={viewingUser}
          managerName={
            users.find((item) => item.id === viewingUser.managerId)?.fullName ??
            "Sin asignar"
          }
          onClose={() => setViewingUser(null)}
        />
      )}
    </div>
  );
}
