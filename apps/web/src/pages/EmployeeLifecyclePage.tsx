import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { AlertCircle, CalendarDays, Check, CheckCircle2, Circle, ClipboardCheck, Plus, Search, UserRoundCog, X } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { hasAnyRole } from "../auth/roles";
import { loadUsers, persistUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";
import { loadAssignments } from "../features/assignments/assignmentStore";
import { buildLifecycle, loadLifecycles, persistLifecycles } from "../features/employee-lifecycle/lifecycleStore";
import type { EmployeeLifecycle, LifecycleFormValues, LifecycleStatus, LifecycleTask, LifecycleType } from "../features/employee-lifecycle/types";

const inputClass = "min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#151922] dark:text-slate-100";
const typeLabels: Record<LifecycleType, string> = { ONBOARDING: "Ingreso", OFFBOARDING: "Egreso" };
const statusLabels: Record<LifecycleStatus, string> = { IN_PROGRESS: "En curso", COMPLETED: "Completado", CANCELLED: "Cancelado" };
const statusStyles: Record<LifecycleStatus, string> = {
  IN_PROGRESS: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/20 dark:bg-blue-400/10 dark:text-blue-300",
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300",
  CANCELLED: "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400",
};
function getCurrentIsoTimestamp() {
  return new Date().toISOString();
}

function getCurrentDate() {
  return getCurrentIsoTimestamp().slice(0, 10);
}

const blankForm: LifecycleFormValues = { userId: "", type: "ONBOARDING", startDate: getCurrentDate(), targetDate: "", notes: "" };

function formatDate(value: string) {
  if (!value) return "Sin fecha";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function getTaskCounts(item: EmployeeLifecycle) {
  const completed = item.tasks.filter((task) => task.completed).length;
  return { completed, total: item.tasks.length, percent: item.tasks.length ? Math.round((completed / item.tasks.length) * 100) : 0 };
}

function Modal({ children, title, onClose }: { children: ReactNode; title: string; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:p-6"><div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-950 dark:text-white">{title}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Completá los datos para iniciar el proceso.</p></div><button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button></div>{children}</section></div>;
}

export default function EmployeeLifecyclePage() {
  const { user: authenticatedUser } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>(() => loadUsers());
  const [items, setItems] = useState<EmployeeLifecycle[]>(() => loadLifecycles());
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | LifecycleType>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | LifecycleStatus>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<LifecycleFormValues>(blankForm);
  const [notice, setNotice] = useState<{ type: "success" | "warning"; text: string } | null>(null);

  const canManage = Boolean(authenticatedUser && hasAnyRole(authenticatedUser.roles, ["ADMIN", "IT_SUPPORT", "HR"]));
  const [activeAssignments] = useState(() => loadAssignments().filter((item) => item.status === "ACTIVE"));
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const userById = useMemo(() => new Map(users.map((item) => [item.id, item])), [users]);
  const filtered = items.filter((item) => {
    const employee = userById.get(item.userId);
    const text = `${employee?.fullName ?? ""} ${employee?.email ?? ""} ${item.notes}`.toLocaleLowerCase("es-AR");
    return (!query.trim() || text.includes(query.trim().toLocaleLowerCase("es-AR"))) && (typeFilter === "ALL" || item.type === typeFilter) && (statusFilter === "ALL" || item.status === statusFilter);
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const counts = {
    total: items.length,
    onboarding: items.filter((item) => item.type === "ONBOARDING" && item.status === "IN_PROGRESS").length,
    offboarding: items.filter((item) => item.type === "OFFBOARDING" && item.status === "IN_PROGRESS").length,
    completed: items.filter((item) => item.status === "COMPLETED").length,
  };

  function saveItems(nextItems: EmployeeLifecycle[], message: string) {
    if (!persistLifecycles(nextItems)) {
      setNotice({ type: "warning", text: "No se pudieron guardar los cambios en este navegador. Revisá el almacenamiento disponible." });
      return false;
    }
    setItems(nextItems);
    setNotice({ type: "success", text: message });
    return true;
  }

  function createProcess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    if (!users.some((item) => item.id === form.userId && item.status === "ACTIVE")) {
      setNotice({ type: "warning", text: "Seleccioná un usuario activo para iniciar el proceso." });
      return;
    }
    if (!form.targetDate || form.targetDate < form.startDate) {
      setNotice({ type: "warning", text: "La fecha objetivo debe ser igual o posterior a la fecha de inicio." });
      return;
    }
    const alreadyOpen = items.some((item) => item.userId === form.userId && item.type === form.type && item.status === "IN_PROGRESS");
    if (alreadyOpen) {
      setNotice({ type: "warning", text: `Este usuario ya tiene un proceso de ${typeLabels[form.type].toLocaleLowerCase("es-AR")} en curso.` });
      return;
    }
    const record = buildLifecycle(form);
    if (saveItems([record, ...items], `Se inició el proceso de ${typeLabels[record.type].toLocaleLowerCase("es-AR")} para ${userById.get(record.userId)?.fullName ?? "el usuario"}.`)) {
      setShowCreate(false);
      setForm({ ...blankForm, startDate: getCurrentDate() });
      setSelectedId(record.id);
    }
  }

  function updateTask(item: EmployeeLifecycle, taskId: string, completed: boolean) {
    if (!canManage || item.status !== "IN_PROGRESS") return;
    const task = item.tasks.find((entry) => entry.id === taskId);
    if (!task) return;
    if (item.type === "OFFBOARDING" && taskId === "assets" && completed) {
      const outstanding = activeAssignments.filter((assignment) => assignment.userId === item.userId);
      if (outstanding.length > 0) {
        setNotice({ type: "warning", text: `No se puede completar la recuperación: el usuario todavía tiene ${outstanding.length} asignación(es) activa(s). Registrá las devoluciones en Asignaciones.` });
        return;
      }
    }
    const nextTasks = item.tasks.map((entry) => entry.id === taskId ? { ...entry, completed, completedAt: completed ? getCurrentIsoTimestamp() : null } : entry);
    const nextItem = { ...item, tasks: nextTasks, updatedAt: getCurrentIsoTimestamp() };
    saveItems(items.map((entry) => entry.id === item.id ? nextItem : entry), completed ? `Se completó la tarea «${task.title}».` : `Se reabrió la tarea «${task.title}».`);
  }

  function completeProcess(item: EmployeeLifecycle) {
    if (!canManage || item.status !== "IN_PROGRESS") return;
    const pending = item.tasks.filter((task) => task.required && !task.completed);
    if (pending.length > 0) {
      setNotice({ type: "warning", text: `Quedan ${pending.length} tarea(s) obligatoria(s) pendientes.` });
      return;
    }
    if (item.type === "OFFBOARDING") {
      const outstanding = activeAssignments.filter((assignment) => assignment.userId === item.userId);
      if (outstanding.length > 0) {
        setNotice({ type: "warning", text: "No se puede cerrar el egreso mientras existan asignaciones activas. Registrá las devoluciones primero." });
        return;
      }
      const nextUsers = users.map((record) => record.id === item.userId ? { ...record, status: "INACTIVE" as const, updatedAt: getCurrentIsoTimestamp() } : record);
      if (!persistUsers(nextUsers)) {
        setNotice({ type: "warning", text: "El proceso no se cerró porque no se pudo actualizar el estado del usuario." });
        return;
      }
      setUsers(nextUsers);
    }
    const nextItem = { ...item, status: "COMPLETED" as const, updatedAt: getCurrentIsoTimestamp() };
    saveItems(items.map((entry) => entry.id === item.id ? nextItem : entry), item.type === "OFFBOARDING" ? "Egreso completado. El usuario quedó inactivo y se conservó su historial." : "Ingreso completado.");
  }

  function cancelProcess(item: EmployeeLifecycle) {
    if (!canManage || item.status !== "IN_PROGRESS") return;
    const nextItem = { ...item, status: "CANCELLED" as const, updatedAt: getCurrentIsoTimestamp() };
    saveItems(items.map((entry) => entry.id === item.id ? nextItem : entry), "El proceso se canceló y se conservó su registro.");
  }

  function reactivateProcess(item: EmployeeLifecycle) {
    if (!canManage || item.status !== "CANCELLED") return;
    const nextItem = { ...item, status: "IN_PROGRESS" as const, updatedAt: getCurrentIsoTimestamp() };
    saveItems(items.map((entry) => entry.id === item.id ? nextItem : entry), "El proceso volvió a quedar en curso.");
  }

  const selectedEmployee = selected ? userById.get(selected.userId) : null;
  const selectedActiveAssignments = selected ? activeAssignments.filter((assignment) => assignment.userId === selected.userId) : [];

  return <div className="space-y-8">
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300"><UserRoundCog size={14} /> Ciclo del empleado</div><h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Ingresos y egresos</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">Coordiná las tareas de incorporación y salida, conservando el checklist y la trazabilidad de cada proceso.</p></div>
      {canManage && <button type="button" onClick={() => { setForm({ ...blankForm, startDate: getCurrentDate() }); setShowCreate(true); }} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"><Plus size={17} />Nuevo proceso</button>}
    </section>

    <div role="note" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"><span className="font-semibold text-slate-800 dark:text-slate-100">Modo de demostración:</span> los procesos se guardan en este navegador. El cierre de un egreso inactiva el usuario en el registro local y exige que no tenga asignaciones activas. La revocación real de accesos deberá integrarse con la API y los sistemas corporativos.</div>
    {!canManage && <div role="note" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">Vista de solo lectura. Podés consultar los procesos y sus checklists, pero no modificar su estado.</div>}
    {notice && <div role="status" className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300"}`}><span>{notice.text}</span><button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso"><X size={16} /></button></div>}

    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[{ label: "Procesos registrados", value: counts.total, caption: "Historial conservado", icon: ClipboardCheck }, { label: "Ingresos en curso", value: counts.onboarding, caption: "Incorporaciones abiertas", icon: UserRoundCog }, { label: "Egresos en curso", value: counts.offboarding, caption: "Salidas por coordinar", icon: CalendarDays }, { label: "Completados", value: counts.completed, caption: "Procesos cerrados", icon: CheckCircle2 }].map((metric) => <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500 dark:text-slate-400">{metric.label}</span><metric.icon size={19} className="text-indigo-500" /></div><p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{metric.value}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{metric.caption}</p></article>)}
    </section>

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10 sm:p-5"><div className="relative"><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} className={`${inputClass} pl-9`} placeholder="Buscar por nombre, correo u observaciones..." aria-label="Buscar procesos" /></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tipo<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as "ALL" | LifecycleType)} className={`${inputClass} mt-1.5 normal-case tracking-normal`}><option value="ALL">Todos los tipos</option><option value="ONBOARDING">Ingresos</option><option value="OFFBOARDING">Egresos</option></select></label><label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Estado<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "ALL" | LifecycleStatus)} className={`${inputClass} mt-1.5 normal-case tracking-normal`}><option value="ALL">Todos los estados</option><option value="IN_PROGRESS">En curso</option><option value="COMPLETED">Completados</option><option value="CANCELLED">Cancelados</option></select></label></div></div>
      {filtered.length === 0 ? <div className="px-6 py-14 text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-white/5"><ClipboardCheck size={23} /></div><h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">No hay procesos para mostrar</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Iniciá un ingreso o egreso, o modificá los filtros de búsqueda.</p></div> : <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{filtered.map((item) => { const employee = userById.get(item.userId); const taskCounts = getTaskCounts(item); return <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} className="flex w-full flex-col gap-3 p-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.025] sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="flex min-w-0 items-start gap-3"><span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ${item.type === "ONBOARDING" ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"}`}><UserRoundCog size={19} /></span><span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900 dark:text-white">{employee?.fullName ?? "Usuario no encontrado"}</span><span className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:text-slate-300">{typeLabels[item.type]}</span></span><span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{employee?.department ?? "Sin área"} · Inicio {formatDate(item.startDate)} · Objetivo {formatDate(item.targetDate)}</span><span className="mt-2 block h-1.5 w-full max-w-64 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${taskCounts.percent}%` }} /></span><span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{taskCounts.completed} de {taskCounts.total} tareas completadas</span></span></div><span className="flex items-center gap-2 self-end sm:self-center"><span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[item.status]}`}>{statusLabels[item.status]}</span><span className="text-sm font-semibold text-indigo-600 dark:text-indigo-300">Ver detalle</span></span></button>; })}</div>}
    </section>

    {showCreate && <Modal title="Iniciar proceso" onClose={() => setShowCreate(false)}><form onSubmit={createProcess} className="space-y-4"><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Tipo de proceso<select required value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as LifecycleType })} className={`${inputClass} mt-1.5`}><option value="ONBOARDING">Ingreso / onboarding</option><option value="OFFBOARDING">Egreso / offboarding</option></select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Usuario<select required value={form.userId} onChange={(event) => setForm({ ...form, userId: event.target.value })} className={`${inputClass} mt-1.5`}><option value="">Seleccioná una persona</option>{users.filter((item) => item.status === "ACTIVE").sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR")).map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.department || "Sin área"}</option>)}</select></label><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Fecha de inicio<input type="date" required value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} className={`${inputClass} mt-1.5`} /></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Fecha objetivo<input type="date" required min={form.startDate} value={form.targetDate} onChange={(event) => setForm({ ...form, targetDate: event.target.value })} className={`${inputClass} mt-1.5`} /></label></div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Observaciones<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={3} maxLength={1000} className={`${inputClass} mt-1.5`} placeholder="Motivo, contexto o información relevante" /></label><div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-white/10 sm:flex-row sm:justify-end"><button type="button" onClick={() => setShowCreate(false)} className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 dark:border-white/10 dark:text-slate-300">Cancelar</button><button type="submit" className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Crear proceso</button></div></form></Modal>}

    {selected && <Modal title={`${typeLabels[selected.type]} · ${selectedEmployee?.fullName ?? "Usuario"}`} onClose={() => setSelectedId(null)}><div className="space-y-5"><div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-slate-50 p-3 dark:bg-white/[0.04]"><p className="text-xs text-slate-500 dark:text-slate-400">Fecha de inicio</p><p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{formatDate(selected.startDate)}</p></div><div className="rounded-lg bg-slate-50 p-3 dark:bg-white/[0.04]"><p className="text-xs text-slate-500 dark:text-slate-400">Fecha objetivo</p><p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{formatDate(selected.targetDate)}</p></div></div><div><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900 dark:text-white">Checklist del proceso</h3><span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[selected.status]}`}>{statusLabels[selected.status]}</span></div><div className="space-y-2">{selected.tasks.map((task: LifecycleTask) => <label key={task.id} className={`flex items-start gap-3 rounded-lg border p-3 ${task.completed ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-400/20 dark:bg-emerald-400/5" : "border-slate-200 dark:border-white/10"}`}><input type="checkbox" checked={task.completed} disabled={!canManage || selected.status !== "IN_PROGRESS"} onChange={(event) => updateTask(selected, task.id, event.target.checked)} className="mt-1 size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-60" /><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">{task.title}{task.required && <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-300">Obligatoria</span>}</span><span className="mt-1 block text-xs leading-5 text-slate-500 dark:text-slate-400">{task.description}</span>{task.completedAt && <span className="mt-1 block text-[11px] text-emerald-700 dark:text-emerald-300">Completada: {formatDate(task.completedAt)}</span>}</span>{task.completed ? <Check size={16} className="mt-0.5 text-emerald-600" /> : <Circle size={16} className="mt-0.5 text-slate-300" />}</label>)}</div></div>{selected.type === "OFFBOARDING" && <div className={`rounded-lg border p-3 text-sm ${selectedActiveAssignments.length ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300"}`}><div className="flex items-start gap-2">{selectedActiveAssignments.length ? <AlertCircle size={17} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}<span>{selectedActiveAssignments.length ? `Hay ${selectedActiveAssignments.length} asignación(es) activa(s) para esta persona. Registrá las devoluciones en Asignaciones antes de completar la tarea de recuperación.` : "No hay asignaciones activas para esta persona."}</span></div></div>}{selected.notes && <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Observaciones</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600 dark:text-slate-400">{selected.notes}</p></div>}<div className="flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">{canManage && selected.status === "IN_PROGRESS" && <><button type="button" onClick={() => completeProcess(selected)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><CheckCircle2 size={16} />Completar proceso</button><button type="button" onClick={() => cancelProcess(selected)} className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">Cancelar proceso</button></>}{canManage && selected.status === "CANCELLED" && <button type="button" onClick={() => reactivateProcess(selected)} className="min-h-10 rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 dark:border-indigo-400/20 dark:text-indigo-300">Reabrir proceso</button>}<button type="button" onClick={() => setSelectedId(null)} className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 dark:border-white/10 dark:text-slate-300">Cerrar detalle</button></div></div></Modal>}
  </div>;
}
