import { useMemo, useState } from "react";
import { Activity, Download, FileBarChart, Package, Search, Ticket, Users } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import type { Role } from "../auth/roles";
import { getAssetAssignedUserId, loadAssets } from "../features/assets/assetStore";
import type { Asset } from "../features/assets/types";
import { loadAssignments } from "../features/assignments/assignmentStore";
import type { AssetAssignment } from "../features/assignments/types";
import { loadRequests } from "../features/requests/requestStore";
import type { RequestRecord, RequestStatus } from "../features/requests/types";
import { loadUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";

type ReportKind = "ASSETS" | "ASSIGNMENTS" | "USERS" | "REQUESTS";
type ReportRow = Record<string, string | number>;
type ReportColumn = { key: string; label: string };

const FULL_ACCESS_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR"];
const OPEN_REQUEST_STATUSES: RequestStatus[] = ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "IN_PROGRESS", "WAITING_USER"];
const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  SUBMITTED: "Recibida",
  PENDING_APPROVAL: "Pendiente de aprobación",
  APPROVED: "Aprobada",
  IN_PROGRESS: "En curso",
  WAITING_USER: "Esperando al usuario",
  RESOLVED: "Resuelta",
  CLOSED: "Cerrada",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
};
const ASSET_STATUS_LABELS: Record<Asset["status"], string> = { ACTIVE: "Activo", INACTIVE: "Inactivo", LOST: "Perdido" };
const REPORT_OPTIONS: { value: ReportKind; label: string; description: string }[] = [
  { value: "ASSETS", label: "Inventario", description: "Estado, categoría y asignación de los activos registrados." },
  { value: "ASSIGNMENTS", label: "Asignaciones", description: "Historial de entrega y devolución de equipos." },
  { value: "USERS", label: "Usuarios", description: "Distribución de usuarios por área y estado." },
  { value: "REQUESTS", label: "Solicitudes", description: "Volumen y estado de solicitudes operativas." },
];

function hasAnyRole(roles: Role[], allowedRoles: Role[]): boolean {
  return roles.some((role) => allowedRoles.includes(role));
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, columns: ReportColumn[], rows: ReportRow[]) {
  const content = [columns.map((column) => escapeCsv(column.label)).join(","), ...rows.map((row) => columns.map((column) => escapeCsv(row[column.key] ?? "")).join(","))].join("\r\n");
  const blob = new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function MetricCard({ label, value, detail, icon: Icon }: { label: string; value: number; detail: string; icon: typeof Package }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Icon size={19} aria-hidden="true" /></span>
      </div>
    </article>
  );
}

function DistributionBars({ title, entries }: { title: string; entries: { label: string; value: number }[] }) {
  const maximum = Math.max(1, ...entries.map((entry) => entry.value));
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#11141b]">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
      <div className="mt-5 space-y-4">
        {entries.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">No hay datos para mostrar.</p> : entries.map((entry) => (
          <div key={entry.label}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm"><span className="truncate text-slate-600 dark:text-slate-300">{entry.label}</span><span className="font-semibold tabular-nums text-slate-900 dark:text-white">{entry.value}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${(entry.value / maximum) * 100}%` }} /></div>
          </div>
        ))}
      </div>
    </section>
  );
}

function createColumns(kind: ReportKind): ReportColumn[] {
  if (kind === "ASSETS") return [{ key: "code", label: "Código" }, { key: "name", label: "Activo" }, { key: "category", label: "Categoría" }, { key: "status", label: "Estado" }, { key: "assignee", label: "Usuario asignado" }, { key: "location", label: "Ubicación" }];
  if (kind === "ASSIGNMENTS") return [{ key: "asset", label: "Activo" }, { key: "user", label: "Usuario" }, { key: "assignedAt", label: "Fecha de asignación" }, { key: "status", label: "Estado" }, { key: "returnedAt", label: "Fecha de devolución" }];
  if (kind === "USERS") return [{ key: "name", label: "Usuario" }, { key: "email", label: "Correo" }, { key: "department", label: "Área" }, { key: "position", label: "Puesto" }, { key: "status", label: "Estado" }];
  return [{ key: "code", label: "Solicitud" }, { key: "title", label: "Título" }, { key: "type", label: "Tipo" }, { key: "priority", label: "Prioridad" }, { key: "status", label: "Estado" }, { key: "requester", label: "Solicitante" }, { key: "createdAt", label: "Fecha de creación" }];
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

export default function ReportsPage() {
  const { user } = useAuth();
  const [reportKind, setReportKind] = useState<ReportKind>("ASSETS");
  const [search, setSearch] = useState("");
  const [assets] = useState<Asset[]>(() => loadAssets());
  const [users] = useState<UserRecord[]>(() => loadUsers());
  const [assignments] = useState<AssetAssignment[]>(() => loadAssignments());
  const [requests] = useState<RequestRecord[]>(() => loadRequests());
  const roles = user?.roles ?? [];
  const hasFullAccess = hasAnyRole(roles, FULL_ACCESS_ROLES);
  const isManager = roles.includes("MANAGER");

  const directReportIds = useMemo(() => new Set(users.filter((item) => item.managerId === user?.id).map((item) => item.id)), [users, user?.id]);
  const scopedUsers = useMemo(() => hasFullAccess ? users : isManager ? users.filter((item) => directReportIds.has(item.id)) : [], [users, hasFullAccess, isManager, directReportIds]);
  const scopedAssets = useMemo(() => hasFullAccess ? assets : isManager ? assets.filter((asset) => {
    const assignedUserId = getAssetAssignedUserId(asset);
    return assignedUserId !== null && directReportIds.has(assignedUserId);
  }) : [], [assets, hasFullAccess, isManager, directReportIds]);
  const scopedAssignments = useMemo(() => hasFullAccess ? assignments : isManager ? assignments.filter((assignment) => directReportIds.has(assignment.userId)) : [], [assignments, hasFullAccess, isManager, directReportIds]);
  const scopedRequests = useMemo(() => hasFullAccess ? requests : isManager ? requests.filter((request) => directReportIds.has(request.requesterId)) : [], [requests, hasFullAccess, isManager, directReportIds]);

  const reportData = useMemo(() => {
    if (reportKind === "ASSETS") {
      const columns = createColumns(reportKind);
      const rows: ReportRow[] = scopedAssets.map((asset) => ({ code: asset.code, name: asset.name, category: asset.category, status: ASSET_STATUS_LABELS[asset.status], assignee: users.find((item) => item.id === getAssetAssignedUserId(asset))?.fullName ?? "Sin asignar", location: asset.location || "Sin ubicación" }));
      return { columns, rows };
    }
    if (reportKind === "ASSIGNMENTS") {
      const columns = createColumns(reportKind);
      const rows: ReportRow[] = scopedAssignments.map((assignment) => ({ asset: assets.find((item) => item.id === assignment.assetId)?.code ?? "Activo no disponible", user: users.find((item) => item.id === assignment.userId)?.fullName ?? "Usuario no disponible", assignedAt: formatDate(assignment.assignedAt), status: assignment.status === "ACTIVE" ? "Activa" : "Devuelta", returnedAt: formatDate(assignment.returnedAt) }));
      return { columns, rows };
    }
    if (reportKind === "USERS") {
      const columns = createColumns(reportKind);
      const rows: ReportRow[] = scopedUsers.map((record) => ({ name: record.fullName, email: record.email, department: record.department, position: record.position, status: record.status === "ACTIVE" ? "Activo" : "Inactivo" }));
      return { columns, rows };
    }
    const columns = createColumns(reportKind);
    const priorityLabels: Record<RequestRecord["priority"], string> = { LOW: "Baja", MEDIUM: "Media", HIGH: "Alta", URGENT: "Urgente" };
    const rows: ReportRow[] = scopedRequests.map((request) => ({ code: request.code, title: request.title, type: request.type === "SUPPORT" ? "Soporte IT" : "Activos", priority: priorityLabels[request.priority], status: REQUEST_STATUS_LABELS[request.status], requester: users.find((item) => item.id === request.requesterId)?.fullName ?? "Usuario no disponible", createdAt: formatDate(request.createdAt) }));
    return { columns, rows };
  }, [reportKind, scopedAssets, scopedAssignments, scopedUsers, scopedRequests, assets, users]);

  const filteredRows = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("es-AR");
    if (!normalized) return reportData.rows;
    return reportData.rows.filter((row) => Object.values(row).some((value) => String(value).toLocaleLowerCase("es-AR").includes(normalized)));
  }, [reportData.rows, search]);

  const assetCategoryDistribution = useMemo(() => [...new Set(scopedAssets.map((asset) => asset.category))].map((label) => ({ label, value: scopedAssets.filter((asset) => asset.category === label).length })).sort((a, b) => b.value - a.value), [scopedAssets]);
  const requestStatusDistribution = useMemo(() => Object.entries(REQUEST_STATUS_LABELS).map(([status, label]) => ({ label, value: scopedRequests.filter((request) => request.status === status).length })).filter((entry) => entry.value > 0).sort((a, b) => b.value - a.value), [scopedRequests]);
  const departmentDistribution = useMemo(() => [...new Set(scopedUsers.map((record) => record.department || "Sin área"))].map((label) => ({ label, value: scopedUsers.filter((record) => (record.department || "Sin área") === label).length })).sort((a, b) => b.value - a.value), [scopedUsers]);
  const activeAssignments = scopedAssignments.filter((assignment) => assignment.status === "ACTIVE").length;
  const openRequests = scopedRequests.filter((request) => OPEN_REQUEST_STATUSES.includes(request.status)).length;
  const currentReport = REPORT_OPTIONS.find((option) => option.value === reportKind) ?? REPORT_OPTIONS[0];

  function exportReport() {
    const date = new Date().toISOString().slice(0, 10);
    downloadCsv(`track-it-${reportKind.toLocaleLowerCase("es-AR")}-${date}.csv`, reportData.columns, filteredRows);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400"><FileBarChart size={17} /> Control y análisis</div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Reportes</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">Consultá indicadores de inventario, asignaciones, usuarios y solicitudes. Los datos respetan el alcance de tu perfil.</p>
        </div>
        <button type="button" onClick={exportReport} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"><Download size={17} aria-hidden="true" /> Exportar CSV</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Activos registrados" value={scopedAssets.length} detail={`${scopedAssets.filter((asset) => asset.status === "ACTIVE").length} en estado activo`} icon={Package} />
        <MetricCard label="Usuarios visibles" value={scopedUsers.length} detail={`${scopedUsers.filter((record) => record.status === "ACTIVE").length} usuarios activos`} icon={Users} />
        <MetricCard label="Asignaciones activas" value={activeAssignments} detail={`${scopedAssignments.length} registros de asignación`} icon={Activity} />
        <MetricCard label="Solicitudes abiertas" value={openRequests} detail={`${scopedRequests.length} solicitudes en total`} icon={Ticket} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)] lg:items-end">
          <div>
            <label htmlFor="report-kind" className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">Tipo de reporte</label>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {REPORT_OPTIONS.map((option) => (
                <button key={option.value} type="button" onClick={() => { setReportKind(option.value); setSearch(""); }} aria-pressed={reportKind === option.value} className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${reportKind === option.value ? "border-indigo-300 bg-indigo-50 dark:border-indigo-400/40 dark:bg-indigo-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.04]"}`}>
                  <span className={`block text-sm font-semibold ${reportKind === option.value ? "text-indigo-700 dark:text-indigo-300" : "text-slate-800 dark:text-slate-200"}`}>{option.label}</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500 dark:text-slate-400">{option.description}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="report-search" className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">Buscar en el reporte</label>
            <div className="relative"><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input id="report-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre, estado, categoría..." className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-white/[0.03] dark:text-white" /></div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <DistributionBars title="Activos por categoría" entries={assetCategoryDistribution} />
        <DistributionBars title="Solicitudes por estado" entries={requestStatusDistribution} />
        <DistributionBars title="Usuarios por área" entries={departmentDistribution} />
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">Detalle: {currentReport.label}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{currentReport.description}</p></div>
          <span className="text-sm text-slate-500 dark:text-slate-400">{filteredRows.length} {filteredRows.length === 1 ? "registro" : "registros"}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/[0.03] dark:text-slate-400"><tr>{reportData.columns.map((column) => <th key={column.key} className="px-5 py-3 font-semibold">{column.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredRows.map((row, index) => <tr key={`${reportKind}-${index}`} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.025]">{reportData.columns.map((column) => <td key={column.key} className="max-w-64 px-5 py-3.5 text-slate-700 dark:text-slate-300"><span className="block truncate">{row[column.key] ?? "—"}</span></td>)}</tr>)}
              {filteredRows.length === 0 && <tr><td colSpan={reportData.columns.length} className="px-5 py-12 text-center"><div className="mx-auto flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"><Search size={19} aria-hidden="true" /></div><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">No encontramos registros</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá con otro término de búsqueda o elegí otro reporte.</p></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-2 border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between"><span>Los reportes respetan el alcance de acceso del usuario.</span><span>La exportación incluye los registros filtrados visibles.</span></div>
      </section>
    </div>
  );
}
