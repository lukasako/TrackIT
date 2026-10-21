import { useMemo, useState, type FormEvent } from "react";
import { AlertCircle, Check, CheckCircle2, ChevronRight, FileText, MessageSquare, PackagePlus, Plus, Search, Send, ShieldCheck, Ticket, X } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { hasAnyRole } from "../auth/roles";
import { loadUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";
import { addRequestComment, buildRequest, changeRequestStatus, loadRequests, persistRequests } from "../features/requests/requestStore";
import type { RequestFormValues, RequestPriority, RequestRecord, RequestStatus, RequestType } from "../features/requests/types";

const TYPE_LABELS: Record<RequestType, string> = { SUPPORT: "Soporte IT", ASSET: "Solicitud de activos" };
const PRIORITY_LABELS: Record<RequestPriority, string> = { LOW: "Baja", MEDIUM: "Media", HIGH: "Alta", URGENT: "Urgente" };
const STATUS_LABELS: Record<RequestStatus, string> = {
  SUBMITTED: "Recibida",
  PENDING_APPROVAL: "Pendiente de aprobación",
  APPROVED: "Aprobada",
  IN_PROGRESS: "En curso",
  WAITING_USER: "Esperando al usuario",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
};
const STATUS_STYLES: Record<RequestStatus, string> = {
  SUBMITTED: "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-400/10 dark:text-blue-300",
  PENDING_APPROVAL: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300",
  APPROVED: "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-400/10 dark:text-violet-300",
  IN_PROGRESS: "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-400/10 dark:text-indigo-300",
  WAITING_USER: "bg-orange-50 text-orange-700 ring-orange-600/20 dark:bg-orange-400/10 dark:text-orange-300",
  RESOLVED: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-white/10 dark:text-slate-300",
};
const EMPTY_FORM: RequestFormValues = { type: "SUPPORT", title: "", description: "", priority: "MEDIUM", requestedItems: [{ category: "Notebook", description: "", quantity: 1 }] };

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

export default function RequestsPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequestRecord[]>(() => loadRequests());
  const [users] = useState<UserRecord[]>(() => loadUsers());
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | RequestType>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RequestStatus>("ALL");
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<RequestRecord | null>(null);
  const [form, setForm] = useState<RequestFormValues>(EMPTY_FORM);
  const [comment, setComment] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const roles = user?.roles ?? [];
  const allRequestsAccess = hasAnyRole(roles, ["ADMIN", "IT_SUPPORT"]);
  const canManageSupport = hasAnyRole(roles, ["ADMIN", "IT_SUPPORT"]);
  const directReportIds = new Set(users.filter((item) => item.managerId === user?.id).map((item) => item.id));
  const visibleRequests = requests.filter((request) => {
    if (allRequestsAccess) return true;
    if (roles.includes("MANAGER")) return request.requesterId === user?.id || directReportIds.has(request.requesterId);
    return request.requesterId === user?.id;
  });

  const filteredRequests = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("es-AR");
    return visibleRequests.filter((request) => {
      const requester = users.find((item) => item.id === request.requesterId);
      const itemText = request.requestedItems.map((item) => `${item.category} ${item.description}`).join(" ");
      const matchesSearch = !normalized || [request.code, request.title, request.description, requester?.fullName, requester?.email, itemText].some((value) => value?.toLocaleLowerCase("es-AR").includes(normalized));
      return matchesSearch && (typeFilter === "ALL" || request.type === typeFilter) && (statusFilter === "ALL" || request.status === statusFilter);
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [visibleRequests, users, search, typeFilter, statusFilter]);

  const pendingApproval = visibleRequests.filter((request) => request.status === "PENDING_APPROVAL").length;
  const openRequests = visibleRequests.filter((request) => ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "IN_PROGRESS", "WAITING_USER"].includes(request.status)).length;
  const resolvedRequests = visibleRequests.filter((request) => request.status === "RESOLVED").length;

  function saveRequests(next: RequestRecord[], message: string) {
    if (!persistRequests(next)) {
      setFeedback({ type: "error", message: "No se pudieron guardar los cambios en este navegador." });
      return false;
    }
    setRequests(next);
    setFeedback({ type: "success", message });
    return true;
  }

  function createNewRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const currentUser = users.find((item) => item.id === user.id);
    try {
      const next = buildRequest(form, user.id, currentUser?.managerId ?? null, requests);
      if (saveRequests([next, ...requests], `Se creó la solicitud ${next.code}.`)) {
        setForm(EMPTY_FORM);
        setShowCreate(false);
      }
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "No se pudo crear la solicitud." });
    }
  }

  function updateStatus(request: RequestRecord, status: RequestStatus, reason = "") {
    try {
      const updated = changeRequestStatus(request, status, reason);
      if (saveRequests(requests.map((item) => item.id === request.id ? updated : item), `La solicitud ${request.code} ahora está: ${STATUS_LABELS[status].toLocaleLowerCase("es-AR")}.`)) setSelected(updated);
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "No se pudo actualizar el estado." });
    }
  }

  function approveRequest(request: RequestRecord, approved: boolean) {
    if (!user || request.requesterId === user.id) return;
    if (approved) {
      updateStatus(request, "APPROVED");
      return;
    }
    const reason = window.prompt("Indicá el motivo del rechazo de la solicitud:") ?? "";
    if (reason.trim()) updateStatus(request, "REJECTED", reason);
  }

  function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !selected) return;
    try {
      const updated = addRequestComment(selected, user.id, comment);
      if (saveRequests(requests.map((item) => item.id === selected.id ? updated : item), "Se agregó el comentario.")) {
        setSelected(updated);
        setComment("");
      }
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "No se pudo agregar el comentario." });
    }
  }

  function addRequestedItem() {
    setForm((current) => ({ ...current, requestedItems: [...current.requestedItems, { category: "Periférico", description: "", quantity: 1 }] }));
  }

  function updateRequestedItem(index: number, field: "category" | "description" | "quantity", value: string | number) {
    setForm((current) => ({ ...current, requestedItems: current.requestedItems.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item) }));
  }

  const selectedRequester = selected ? users.find((item) => item.id === selected.requesterId) : undefined;
  const selectedManagerCanApprove = Boolean(user && selected && selected.status === "PENDING_APPROVAL" && selected.type === "ASSET" && selected.managerId === user.id && selected.requesterId !== user.id && roles.includes("MANAGER"));
  const selectedCanManage = Boolean(selected && canManageSupport && (selected.type === "SUPPORT" || selected.status === "APPROVED" || selected.status === "IN_PROGRESS" || selected.status === "WAITING_USER" || selected.status === "RESOLVED"));
  const selectedCanComment = Boolean(user && selected && (selected.requesterId === user.id || canManageSupport || selectedManagerCanApprove || (roles.includes("MANAGER") && directReportIds.has(selected.requesterId))));
  const selectedCanCancel = Boolean(user && selected && selected.requesterId === user.id && ["SUBMITTED", "PENDING_APPROVAL", "APPROVED"].includes(selected.status));

  const stats = [
    { label: "Solicitudes abiertas", value: openRequests, icon: Ticket, className: "bg-indigo-50 text-indigo-600 dark:bg-indigo-400/10 dark:text-indigo-300" },
    { label: "Pendientes de aprobación", value: pendingApproval, icon: ShieldCheck, className: "bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300" },
    { label: "Resueltas", value: resolvedRequests, icon: CheckCircle2, className: "bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300" },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400"><Ticket size={17} /> Operaciones</div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Solicitudes IT</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-400">Centralizá pedidos de soporte y equipamiento, gestioná aprobaciones y mantené la conversación vinculada a cada solicitud.</p>
        </div>
        <button type="button" onClick={() => { setFeedback(null); setForm(EMPTY_FORM); setShowCreate(true); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"><Plus size={17} /> Nueva solicitud</button>
      </div>

      {feedback && <div role="status" className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${feedback.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-200" : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/20 dark:bg-rose-400/10 dark:text-rose-200"}`}>{feedback.type === "success" ? <CheckCircle2 size={17} className="mt-0.5 shrink-0" /> : <AlertCircle size={17} className="mt-0.5 shrink-0" />}{feedback.message}</div>}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => { const Icon = stat.icon; return <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#171b24]"><div className="flex items-center justify-between"><p className="text-sm text-slate-500 dark:text-slate-400">{stat.label}</p><span className={`flex size-10 items-center justify-center rounded-xl ${stat.className}`}><Icon size={19} /></span></div><p className="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{stat.value}</p></div>; })}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#171b24]">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10 lg:flex-row lg:items-center lg:justify-between lg:p-5">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">Listado de solicitudes</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{filteredRequests.length} resultado{filteredRequests.length === 1 ? "" : "s"}</p></div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="relative block"><span className="sr-only">Buscar solicitudes</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar..." className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-white" /></label>
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as "ALL" | RequestType)} aria-label="Filtrar por tipo" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="ALL">Todos los tipos</option><option value="SUPPORT">Soporte IT</option><option value="ASSET">Activos</option></select>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "ALL" | RequestStatus)} aria-label="Filtrar por estado" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="ALL">Todos los estados</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </div>
        </div>
        {filteredRequests.length === 0 ? <div className="flex flex-col items-center px-6 py-14 text-center"><FileText size={34} className="text-slate-300 dark:text-slate-600" /><h3 className="mt-3 font-semibold text-slate-900 dark:text-white">No hay solicitudes para mostrar</h3><p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">Probá cambiar los filtros o creá una nueva solicitud.</p></div> : <div className="divide-y divide-slate-100 dark:divide-white/5">{filteredRequests.map((request) => { const requester = users.find((item) => item.id === request.requesterId); return <button key={request.id} type="button" onClick={() => { setSelected(request); setComment(""); }} className="flex w-full flex-col gap-3 px-4 py-4 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:hover:bg-white/[0.03] sm:flex-row sm:items-center sm:px-5"><div className="flex min-w-0 flex-1 items-start gap-3"><span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ${request.type === "ASSET" ? "bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300" : "bg-indigo-50 text-indigo-600 dark:bg-indigo-400/10 dark:text-indigo-300"}`}>{request.type === "ASSET" ? <PackagePlus size={19} /> : <MessageSquare size={19} />}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{request.code}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[request.status]}`}>{STATUS_LABELS[request.status]}</span></div><p className="mt-1 truncate font-semibold text-slate-900 dark:text-white">{request.title}</p><p className="mt-1 line-clamp-1 text-sm text-slate-500 dark:text-slate-400">{request.description}</p><p className="mt-2 text-xs text-slate-400">{requester?.fullName ?? "Usuario"} · {TYPE_LABELS[request.type]} · Prioridad {PRIORITY_LABELS[request.priority]}</p></div></div><div className="flex items-center justify-between gap-3 pl-[52px] sm:justify-end sm:pl-0"><span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(request.createdAt)}</span><ChevronRight size={17} className="text-slate-400" /></div></button>; })}</div>}
      </section>

      {showCreate && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false); }}><section role="dialog" aria-modal="true" aria-labelledby="request-create-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-[#171b24]"><div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-white/10"><div><h2 id="request-create-title" className="text-lg font-bold text-slate-950 dark:text-white">Crear solicitud</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Completá la información para iniciar el seguimiento.</p></div><button type="button" onClick={() => setShowCreate(false)} aria-label="Cerrar" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={19} /></button></div><form onSubmit={createNewRequest} className="space-y-5 p-5"><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Tipo de solicitud<select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as RequestType }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="SUPPORT">Soporte IT</option><option value="ASSET">Solicitud de activos</option></select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Prioridad<select value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as RequestPriority }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white">{Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Título<input required maxLength={120} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Ej. No puedo acceder al correo" className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white" /></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Descripción<textarea required rows={3} maxLength={2000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Describí el problema o la necesidad con el mayor detalle posible." className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white" /></label>{form.type === "ASSET" && <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4 dark:border-violet-400/20 dark:bg-violet-400/5"><div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Artículos solicitados</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Esta solicitud se enviará al responsable para su aprobación.</p></div><button type="button" onClick={addRequestedItem} className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-violet-700 dark:border-violet-400/20 dark:bg-[#171b24] dark:text-violet-300"><Plus size={14} /> Agregar</button></div>{form.requestedItems.map((item, index) => <div key={index} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#11141b] sm:grid-cols-[1fr_2fr_90px_auto]"><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Categoría<select value={item.category} onChange={(event) => updateRequestedItem(index, "category", event.target.value)} className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm dark:border-white/10 dark:bg-[#171b24] dark:text-white"><option>Notebook</option><option>Monitor</option><option>Periférico</option><option>Celular</option><option>Almacenamiento</option><option>Otro</option></select></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Descripción<input required value={item.description} onChange={(event) => updateRequestedItem(index, "description", event.target.value)} placeholder="Modelo o necesidad" className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm dark:border-white/10 dark:bg-[#171b24] dark:text-white" /></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Cantidad<input required min={1} max={20} type="number" value={item.quantity} onChange={(event) => updateRequestedItem(index, "quantity", Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm dark:border-white/10 dark:bg-[#171b24] dark:text-white" /></label><div className="flex items-end"><button type="button" disabled={form.requestedItems.length === 1} onClick={() => setForm((current) => ({ ...current, requestedItems: current.requestedItems.filter((_, itemIndex) => itemIndex !== index) }))} aria-label="Quitar artículo" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10"><X size={16} /></button></div></div>)}</div>}<div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-white/10 sm:flex-row sm:justify-end"><button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">Cancelar</button><button type="submit" className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"><Send size={16} /> Enviar solicitud</button></div></form></section></div>}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="request-detail-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-[#171b24]">
            <div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-white/10">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{selected.code}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[selected.status]}`}>{STATUS_LABELS[selected.status]}</span>
                </div>
                <h2 id="request-detail-title" className="mt-2 text-xl font-bold text-slate-950 dark:text-white">{selected.title}</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{TYPE_LABELS[selected.type]} · Creada {formatDate(selected.createdAt)}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Cerrar" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={19} /></button>
            </div>
            <div className="grid gap-6 p-5 lg:grid-cols-[1fr_0.9fr]">
              <div className="space-y-5">
                <section>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Descripción</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600 dark:text-slate-300">{selected.description}</p>
                </section>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.04]"><p className="text-xs text-slate-500 dark:text-slate-400">Solicitante</p><p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{selectedRequester?.fullName ?? "Usuario"}</p></div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.04]"><p className="text-xs text-slate-500 dark:text-slate-400">Prioridad</p><p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{PRIORITY_LABELS[selected.priority]}</p></div>
                </div>
                {selected.requestedItems.length > 0 && (
                  <section>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Artículos solicitados</h3>
                    <div className="mt-2 space-y-2">
                      {selected.requestedItems.map((item) => (
                        <div key={item.id} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
                          <PackagePlus size={18} className="mt-0.5 text-violet-500" />
                          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900 dark:text-white">{item.category} · {item.description}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Cantidad: {item.quantity}</p></div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {selected.rejectionReason && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/5 dark:text-rose-200"><p className="font-semibold">Motivo del rechazo</p><p className="mt-1">{selected.rejectionReason}</p></div>}
                <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Acciones</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedManagerCanApprove && <><button type="button" onClick={() => approveRequest(selected, true)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"><Check size={14} /> Aprobar</button><button type="button" onClick={() => approveRequest(selected, false)} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-400/20 dark:text-rose-300 dark:hover:bg-rose-400/10"><X size={14} /> Rechazar</button></>}
                    {selectedCanManage && selected.status === "SUBMITTED" && <button type="button" onClick={() => updateStatus(selected, "IN_PROGRESS")} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500">Tomar y comenzar</button>}
                    {selectedCanManage && selected.status === "APPROVED" && <button type="button" onClick={() => updateStatus(selected, "IN_PROGRESS")} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500">Comenzar gestión</button>}
                    {selectedCanManage && selected.status === "IN_PROGRESS" && <><button type="button" onClick={() => updateStatus(selected, "WAITING_USER")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-300">Esperar al usuario</button><button type="button" onClick={() => updateStatus(selected, "RESOLVED")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500">Marcar resuelta</button></>}
                    {selectedCanManage && selected.status === "WAITING_USER" && <button type="button" onClick={() => updateStatus(selected, "IN_PROGRESS")} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500">Retomar gestión</button>}
                    {selectedCanManage && selected.status === "RESOLVED" && <button type="button" onClick={() => updateStatus(selected, "IN_PROGRESS")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-300">Reabrir solicitud</button>}
                    {selectedCanCancel && <button type="button" onClick={() => updateStatus(selected, "CANCELLED")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-300">Cancelar solicitud</button>}
                    {!selectedManagerCanApprove && !selectedCanManage && !selectedCanCancel && <p className="text-xs text-slate-500 dark:text-slate-400">No hay acciones disponibles para tu perfil en el estado actual.</p>}
                  </div>
                </div>
              </div>
              <div className="flex min-h-80 flex-col rounded-xl border border-slate-200 dark:border-white/10">
                <div className="border-b border-slate-200 p-4 dark:border-white/10"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><MessageSquare size={16} /> Conversación</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Los comentarios quedan asociados a esta solicitud.</p></div>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {selected.comments.length === 0 ? <div className="py-8 text-center"><MessageSquare size={24} className="mx-auto text-slate-300 dark:text-slate-600" /><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Todavía no hay comentarios.</p></div> : selected.comments.map((entry) => { const author = users.find((item) => item.id === entry.authorId); return <div key={entry.id} className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.04]"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{author?.fullName ?? "Equipo de soporte"}</p><time className="text-[10px] text-slate-400">{formatDate(entry.createdAt)}</time></div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{entry.body}</p></div>; })}
                </div>
                {selectedCanComment && <form onSubmit={addComment} className="border-t border-slate-200 p-3 dark:border-white/10"><label className="sr-only" htmlFor="request-comment">Nuevo comentario</label><textarea id="request-comment" value={comment} onChange={(event) => setComment(event.target.value)} rows={2} maxLength={1000} placeholder="Escribí un comentario..." className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#11141b] dark:text-white" /><button type="submit" className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500"><Send size={15} /> Enviar comentario</button></form>}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
